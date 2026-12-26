import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma } from '@openconferences/db';
import { PaymentProviderRegistry } from '../../src/billing/payment-provider.registry.ts';
import {
  lastTestNotifications,
  resetLastTestNotification,
} from '../../src/messaging/notification.service.ts';
import {
  bootTestApp,
  completeReview,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
  type SessionUser,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

/** Email keys that belong to a module. None may be sent while that module is off. */
const MODULE_EMAILS: Record<string, RegExp> = {
  registration: /^registration\./,
  reminderDigests: /^reviewer\.reminder_digest$/,
};

/**
 * The Phase 2 exit test: one conference driven through its whole life using
 * only the API, the way an organiser, authors and reviewers would.
 *
 * Three conferences pass it:
 *
 * - a default conference, created with nothing changed: every optional module
 *   off apart from revisions and final versions, which a new conference has on
 *   (decision D14);
 * - the same with registration switched on, through to a paid registration;
 * - a legacy conference, set up like the live ones, behaving as it did before.
 */
describe('Conference lifecycle', () => {
  let app: INestApplication;
  let organizationId = '';
  let admin: SessionUser;
  let author: SessionUser;
  let reviewer: SessionUser;
  /** Every status the API answered with, so each stage can check none was a server error. */
  const statuses: Array<{ route: string; status: number }> = [];

  const api = () => request(app.getHttpServer());
  async function call(
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    who: SessionUser,
    body?: object,
    headers: Record<string, string> = {},
  ) {
    let req = api()[method](`/api/v1${path}`).set('Cookie', who.cookie);
    for (const [name, value] of Object.entries(headers)) req = req.set(name, value);
    const res = await (body ? req.send(body) : req);
    statuses.push({ route: `${method.toUpperCase()} ${path}`, status: res.status });
    return res;
  }
  const serverErrors = () => statuses.filter((row) => row.status >= 500);

  /** Creates a paper as the author, uploads its file and submits it. */
  async function submitPaper(conferenceId: string, title: string): Promise<string> {
    const created = await call('post', `/conferences/${conferenceId}/papers`, author, {
      title,
      abstract: 'An abstract long enough to describe the work.',
      keywords: ['lifecycle'],
    });
    expect(created.status, created.body.detail).toBe(201);
    const paperId = created.body.id as string;

    const base = `/conferences/${conferenceId}/papers/${paperId}`;
    const initiate = await call('post', `${base}/versions/initiate`, author, {
      originalFilename: 'paper.pdf',
      contentType: 'application/pdf',
      sizeBytes: 4096,
    });
    expect(initiate.status, initiate.body.detail).toBe(200);
    const complete = await call('post', `${base}/versions/complete`, author, {
      objectKey: initiate.body.objectKey,
      kind: 'SUBMISSION',
    });
    expect(complete.status, complete.body.detail).toBe(201);

    // A returning author can have a draft created before affiliations were required.
    const blocked = await call('post', `${base}/submit`, author);
    expect(blocked.status).toBe(409);
    expect(blocked.body.detail).toMatch(/affiliation/i);
    const corresponding = created.body.authorships.find(
      (entry: { isCorresponding: boolean }) => entry.isCorresponding,
    );
    const corrected = await call('patch', `${base}/authorships/${corresponding.id}`, author, {
      affiliation: 'Example University',
    });
    expect(corrected.status, corrected.body.detail).toBe(200);

    const submitted = await call('post', `${base}/submit`, author);
    expect(submitted.status, submitted.body.detail).toBe(200);
    return paperId;
  }

  async function phasesVersion(conferenceId: string): Promise<number> {
    return (await call('get', `/conferences/${conferenceId}/phases`, admin)).body.version;
  }

  /** Records a decision, sending the paper version the organiser last saw. */
  async function decide(conferenceId: string, paperId: string, outcome: string) {
    const { version } = await prisma.paper.findUniqueOrThrow({ where: { id: paperId } });
    return call('post', `/conferences/${conferenceId}/papers/${paperId}/decision`, admin, {
      outcome,
      version,
    });
  }

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    const person = (label: string, twoFactorEnabled = false) =>
      createUserWithSession(
        app,
        `lifecycle-${label}-${uniqueSuffix()}@example.com`,
        `Lifecycle ${label}`,
        { twoFactorEnabled },
      );
    admin = await person('admin', true);
    author = await person('author');
    reviewer = await person('reviewer');
    await grantRoles({ userId: admin.userId, organizationId, roles: ['ORG_ADMIN'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('a default conference, with nothing changed', () => {
    let conferenceId = '';
    const papers = { accept: '', reject: '', revise: '', paying: '' };

    it('is created through the API with a main track and no configuration', async () => {
      resetLastTestNotification();
      const res = await call('post', '/conferences', admin, {
        organizationId,
        slug: `lifecycle-${uniqueSuffix()}`,
        name: 'Lifecycle Default Conference',
      });

      expect(res.status).toBe(201);
      conferenceId = res.body.id;
      expect(await prisma.track.count({ where: { conferenceId } })).toBe(1);
      expect(res.body.cfpOpensAt).toBeNull();
      const on = Object.entries(res.body.modules as Record<string, boolean>)
        .filter(([, value]) => value)
        .map(([key]) => key);
      expect(on).toEqual(['revisions', 'finalVersions']);
    });

    it('can be read back by the person who created it', async () => {
      const res = await call('get', `/conferences/${conferenceId}`, admin);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(conferenceId);
    });

    it('opens for submissions once only the submission dates are set', async () => {
      const phases = await call('put', `/conferences/${conferenceId}/phases`, admin, {
        version: await phasesVersion(conferenceId),
        phases: [
          { kind: 'SUBMISSION', opensAt: inDays(-1), closesAt: inDays(30) },
          { kind: 'REVIEW', closesAt: inDays(60) },
        ],
      });
      expect(phases.status, phases.body.detail).toBe(200);

      const opened = await call('patch', `/conferences/${conferenceId}/status`, admin, {
        status: 'CFP_OPEN',
      });
      expect(opened.status, opened.body.detail).toBe(200);
      expect(opened.body.status).toBe('CFP_OPEN');
    });

    it('lets an author join from the submit link and submit papers', async () => {
      const link = await call('get', `/conferences/${conferenceId}/author-join-link`, admin);
      expect(link.status, link.body.detail).toBe(200);
      const token = (link.body.token ??
        new URL(link.body.url).searchParams.get('token') ??
        String(link.body.url).split('/').pop()) as string;

      const joined = await call('post', '/conferences/join-as-author', author, { token });
      expect(joined.status, joined.body.detail).toBeLessThan(300);

      papers.accept = await submitPaper(conferenceId, 'A paper to accept');
      papers.reject = await submitPaper(conferenceId, 'A paper to reject');
      papers.revise = await submitPaper(conferenceId, 'A paper to revise');
    });

    it('lets the organiser assign a reviewer to a paper', async () => {
      await grantRoles({
        userId: reviewer.userId,
        organizationId,
        conferenceId,
        roles: ['REVIEWER'],
      });

      const res = await call(
        'post',
        `/conferences/${conferenceId}/papers/${papers.accept}/assignments`,
        admin,
        { reviewerUserId: reviewer.userId },
      );
      expect(res.status, res.body.detail).toBe(201);
    });

    it('accepts a complete review and refuses an incomplete one', async () => {
      const assignment = await prisma.reviewerAssignment.findFirstOrThrow({
        where: { paperId: papers.accept, reviewerUserId: reviewer.userId },
      });
      const url = `/conferences/${conferenceId}/assignments/${assignment.id}/review`;

      const draft = await call(
        'put',
        url,
        reviewer,
        completeReview({ recommendation: null as never }),
      );
      expect(draft.status, draft.body.detail).toBe(200);
      const refused = await call('post', `${url}/submit`, reviewer, {
        version: draft.body.version,
      });
      expect(refused.status).toBe(400);
      expect(refused.body.detail).toMatch(/Recommendation is required/);

      const saved = await call(
        'put',
        url,
        reviewer,
        completeReview({ version: draft.body.version }),
      );
      expect(saved.status, saved.body.detail).toBe(200);
      const submitted = await call('post', `${url}/submit`, reviewer, {
        version: saved.body.version,
      });
      expect(submitted.status, submitted.body.detail).toBe(200);
    });

    it('records accept, reject and revision decisions with no registration opened', async () => {
      for (const [paper, outcome] of [
        [papers.accept, 'ACCEPT'],
        [papers.reject, 'REJECT'],
        [papers.revise, 'MINOR_REVISION'],
      ] as const) {
        const res = await decide(conferenceId, paper, outcome);
        expect(res.status, `${outcome}: ${res.body.detail}`).toBe(201);
      }

      expect(await prisma.registration.count({ where: { conferenceId } })).toBe(0);
    });

    it('sends no email that belongs to a module that is off', () => {
      const sent = lastTestNotifications.map((mail) => mail.templateKey);
      expect(sent.length).toBeGreaterThan(0);
      for (const [module, keys] of Object.entries(MODULE_EMAILS)) {
        expect(
          sent.filter((key) => keys.test(key)),
          module,
        ).toEqual([]);
      }
    });

    it('never answers with a server error along the way', () => {
      expect(serverErrors()).toEqual([]);
    });

    describe('the same conference with registration switched on', () => {
      const configuration = () => `/conferences/${conferenceId}/configuration`;
      const switchRegistration = async () => {
        const current = await call('get', configuration(), admin);
        return call('patch', configuration(), admin, {
          version: current.body.version,
          modules: { registration: true },
        });
      };

      it('refuses to switch registration on until fees and a deadline are set', async () => {
        const noFees = await switchRegistration();
        expect(noFees.status).toBe(422);
        expect(noFees.body.detail).toMatch(/Set the currency and the fees/);

        const fees = await call('patch', `/conferences/${conferenceId}/settings`, admin, {
          feeSchedule: {
            currency: 'EUR',
            matrix: {
              REGULAR: { EARLY: 20000, REGULAR: 20000 },
              STUDENT: { EARLY: 10000, REGULAR: 10000 },
            },
          },
        });
        expect(fees.status, fees.body.detail).toBe(200);

        // The registration phase belongs to the module, so it cannot be set yet.
        const phase = await call('put', `/conferences/${conferenceId}/phases`, admin, {
          version: await phasesVersion(conferenceId),
          phases: [{ kind: 'REGISTRATION', closesAt: inDays(90) }],
        });
        expect(phase.status).toBe(403);

        const noDeadline = await switchRegistration();
        expect(noDeadline.status).toBe(422);
        expect(noDeadline.body.detail).toMatch(/Set the registration deadline/);
      });

      it('opens a registration when a paper is accepted', async () => {
        // An organiser sets the deadline in the settings, then switches the module on.
        const deadline = await call('patch', `/conferences/${conferenceId}/settings`, admin, {
          registrationDueAt: inDays(90),
        });
        expect(deadline.status, deadline.body.detail).toBe(200);
        const on = await switchRegistration();
        expect(on.status, on.body.detail).toBe(200);

        papers.paying = await submitPaper(conferenceId, 'A paper that will pay');
        const accepted = await decide(conferenceId, papers.paying, 'ACCEPT');
        expect(accepted.status, accepted.body.detail).toBe(201);

        const registration = await prisma.registration.findFirstOrThrow({
          where: { paperId: papers.paying },
        });
        // The amount is set once the author says how they register.
        expect(registration.currency).toBe('EUR');
        expect(registration.status).toBe('PENDING');
      });

      it('takes a payment through the test payment account', async () => {
        const base = `/conferences/${conferenceId}/papers/${papers.paying}/registration`;
        const registered = await call('post', base, author, {
          audience: 'REGULAR',
          billingName: 'Lifecycle Author',
          billingAddress: '1 Example Street',
          billingCountry: 'DE',
          billingAffiliation: 'Example University',
        });
        expect(registered.status, registered.body.detail).toBe(201);

        const order = await call(
          'post',
          `${base}/payment`,
          author,
          {},
          { 'Idempotency-Key': generateId() },
        );
        expect(order.status, order.body.detail).toBe(200);
        // The price is fixed on the order: the regular fee, in the conference currency.
        expect(order.body.currency).toBe('EUR');
        expect(order.body.amountMinor).toBe(20000);

        const provider = app.get(PaymentProviderRegistry).getMockProvider();
        const payload = provider.buildCaptureWebhook(order.body.orderId, `pay_life${Date.now()}`);
        const signature = provider.signWebhookPayload(Buffer.from(JSON.stringify(payload)));
        const captured = await api()
          .post('/api/v1/webhooks/razorpay')
          .set('x-razorpay-signature', signature)
          .set('Content-Type', 'application/json')
          .send(payload);
        expect(captured.status).toBeLessThan(300);

        const registration = await prisma.registration.findFirstOrThrow({
          where: { paperId: papers.paying },
        });
        expect(registration.status).toBe('PAID');
      });

      it('never answers with a server error along the way', () => {
        expect(serverErrors()).toEqual([]);
      });
    });
  });

  describe('a legacy conference, set up like the live ones', () => {
    let conferenceId = '';

    beforeAll(async () => {
      conferenceId = (await createConference({ organizationId, preset: 'legacy' })).id;
    });

    it('returns the same conference fields as before Phase 2', async () => {
      const res = await call('get', `/conferences/${conferenceId}`, admin);
      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conferenceId } });

      expect(res.status).toBe(200);
      for (const field of [
        'cfpOpensAt',
        'cfpClosesAt',
        'biddingOpensAt',
        'biddingClosesAt',
        'reviewDueAt',
        'rebuttalDueAt',
        'decisionDueAt',
        'cameraReadyDueAt',
        'registrationDueAt',
      ] as const) {
        expect(res.body[field], field).toBe(stored[field]?.toISOString() ?? null);
      }
      expect(res.body.feeSchedule.currency).toBe('USD');
      expect(res.body.reviewConfig.minimumReviews).toBe(1);
    });

    it('keeps both old registration deadline fields readable', async () => {
      const res = await call('get', `/conferences/${conferenceId}`, admin);
      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conferenceId } });
      const schedule = stored.feeSchedule as { registrationDeadlineAt: string };

      expect(res.body.registrationDueAt).toBe(stored.registrationDueAt!.toISOString());
      expect(res.body.feeSchedule.registrationDeadlineAt).toBe(schedule.registrationDeadlineAt);
    });

    it('accepts a paper and opens a paid registration, as it does today', async () => {
      const paperId = generateId();
      await prisma.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId,
          trackId: (await prisma.track.findFirstOrThrow({ where: { conferenceId } })).id,
          submittedById: author.userId,
          title: 'A legacy paper',
          abstract: 'Abstract',
          keywords: ['legacy'],
          status: 'SUBMITTED',
          submittedAt: new Date(),
          authorships: {
            create: {
              id: generateId(),
              userId: author.userId,
              fullName: 'Lifecycle author',
              email: `legacy-${uniqueSuffix()}@example.com`,
              order: 1,
              isCorresponding: true,
            },
          },
        },
      });

      const res = await decide(conferenceId, paperId, 'ACCEPT');

      expect(res.status, res.body.detail).toBe(201);
      const registration = await prisma.registration.findFirstOrThrow({ where: { paperId } });
      // Today a registration opens owing nothing until the author chooses a rate.
      expect(registration.currency).toBe('USD');
      expect(registration.status).toBe('PENDING');
    });

    it('never answers with a server error along the way', () => {
      expect(serverErrors()).toEqual([]);
    });
  });
});
