import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  loadConferenceRuntime,
  phaseOf,
  prisma,
  submissionWindowOf,
  withTenantContext,
} from '@openconferences/db';
import { effectiveConferenceStatus } from '@openconferences/schemas';
import {
  asApiRole,
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  legacyFeeSchedule,
  setModules,
  uniqueSuffix,
  type ConferenceOverrides,
  type ConferencePreset,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);

type Phase = { kind: string; opensAt: string | null; closesAt: string | null };

/**
 * A conference's dates as rows: one per phase. Until cutover the older date
 * columns are still the place that is written, and the database rebuilds the
 * rows from them, so the two can never disagree.
 */
describe('Conference phases', () => {
  let app: INestApplication;
  let organizationId = '';
  let organizer = { userId: '', cookie: '' };
  let author = { userId: '', cookie: '' };

  async function conferenceWith(
    preset: ConferencePreset,
    overrides: ConferenceOverrides = {},
  ): Promise<TestConference> {
    const conference = await createConference({ organizationId, preset, overrides });
    const conferenceId = conference.id;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId,
      roles: ['ORGANIZER'],
    });
    await grantRoles({ userId: author.userId, organizationId, conferenceId, roles: ['AUTHOR'] });
    return conference;
  }

  const read = (conference: TestConference, cookie = organizer.cookie) =>
    request(app.getHttpServer())
      .get(`/api/v1/conferences/${conference.id}/phases`)
      .set('Cookie', cookie);

  const write = (conference: TestConference, body: object, cookie = organizer.cookie) =>
    request(app.getHttpServer())
      .put(`/api/v1/conferences/${conference.id}/phases`)
      .set('Cookie', cookie)
      .send(body);

  async function phasesOf(conference: TestConference): Promise<Map<string, Phase>> {
    const res = await read(conference);
    expect(res.status).toBe(200);
    return new Map((res.body.phases as Phase[]).map((phase) => [phase.kind, phase]));
  }

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    const person = (label: string, twoFactorEnabled: boolean) =>
      createUserWithSession(
        app,
        `phases-${label}-${uniqueSuffix()}@example.com`,
        `Phases ${label}`,
        { twoFactorEnabled },
      );
    organizer = await person('organizer', true);
    author = await person('author', false);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('rows built from the older columns', () => {
    it('has no phases when a conference has no dates', async () => {
      const conference = await conferenceWith('default');

      const res = await read(conference);
      expect(res.status).toBe(200);
      expect(res.body.phases).toEqual([]);
    });

    it('has one row per dated phase, in the order they happen', async () => {
      const conference = await conferenceWith('legacy');
      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });

      const res = await read(conference);
      const phases = res.body.phases as Phase[];

      // The legacy preset has bidding switched off, so it has no bidding phase.
      expect(phases.map((phase) => phase.kind)).toEqual([
        'SUBMISSION',
        'REVIEW',
        'AUTHOR_RESPONSE',
        'DECISION',
        'FINAL_VERSION',
        'EARLY_PRICE',
        'REGISTRATION',
      ]);
      expect(phases[0]).toEqual({
        kind: 'SUBMISSION',
        opensAt: stored.cfpOpensAt!.toISOString(),
        closesAt: stored.cfpClosesAt!.toISOString(),
      });
      expect(phases[1]).toEqual({
        kind: 'REVIEW',
        opensAt: null,
        closesAt: stored.reviewDueAt!.toISOString(),
      });
    });

    it('takes the registration deadline from the fee schedule first', async () => {
      const conference = await conferenceWith('legacy');
      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
      const schedule = stored.feeSchedule as { registrationDeadlineAt: string };

      const phases = await phasesOf(conference);

      // The preset holds the deadline twice with different values, as live data does.
      expect(stored.registrationDueAt!.toISOString()).not.toBe(schedule.registrationDeadlineAt);
      expect(phases.get('REGISTRATION')?.closesAt).toBe(schedule.registrationDeadlineAt);
    });

    it('falls back to the column when the fee schedule has no deadline', async () => {
      const due = inDays(50);
      const conference = await conferenceWith('legacy', {
        registrationDueAt: due,
        feeSchedule: { ...legacyFeeSchedule(), registrationDeadlineAt: null },
      });

      expect((await phasesOf(conference)).get('REGISTRATION')?.closesAt).toBe(due.toISOString());
    });

    it('ignores a fee schedule date that is not a date', async () => {
      const due = inDays(50);
      const conference = await conferenceWith('legacy', {
        registrationDueAt: due,
        feeSchedule: {
          ...legacyFeeSchedule(),
          registrationDeadlineAt: 'soon',
          earlyBirdEndsAt: 'never',
        },
      });

      const phases = await phasesOf(conference);
      expect(phases.get('REGISTRATION')?.closesAt).toBe(due.toISOString());
      expect(phases.has('EARLY_PRICE')).toBe(false);
    });

    it('follows a change made through the older settings save', async () => {
      const conference = await conferenceWith('legacy');
      const closes = inDays(3).toISOString();

      const saved = await request(app.getHttpServer())
        .patch(`/api/v1/conferences/${conference.id}/settings`)
        .set('Cookie', organizer.cookie)
        .send({ cfpClosesAt: closes, decisionDueAt: null });
      expect(saved.status).toBe(200);

      const phases = await phasesOf(conference);
      expect(phases.get('SUBMISSION')?.closesAt).toBe(closes);
      expect(phases.has('DECISION')).toBe(false);
    });

    it('is kept in step when the restricted database role makes the change', async () => {
      const conference = await conferenceWith('legacy');
      const due = inDays(9).toISOString();

      const saved = await asApiRole(() =>
        request(app.getHttpServer())
          .patch(`/api/v1/conferences/${conference.id}/settings`)
          .set('Cookie', organizer.cookie)
          .send({ reviewDueAt: due, rebuttalDueAt: null }),
      );
      expect(saved.status).toBe(200);

      const phases = await asApiRole(() => phasesOf(conference));
      expect(phases.get('REVIEW')?.closesAt).toBe(due);
      expect(phases.has('AUTHOR_RESPONSE')).toBe(false);
    });
  });

  describe('phases that belong to a module', () => {
    it('exist only while the module is on, and keep their dates while it is off', async () => {
      const conference = await conferenceWith('legacy');
      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
      expect((await phasesOf(conference)).has('BIDDING')).toBe(false);

      await setModules(conference.id, { reviewerBidding: true });
      expect((await phasesOf(conference)).get('BIDDING')).toEqual({
        kind: 'BIDDING',
        opensAt: stored.biddingOpensAt!.toISOString(),
        closesAt: stored.biddingClosesAt!.toISOString(),
      });

      await setModules(conference.id, { reviewerBidding: false });
      expect((await phasesOf(conference)).has('BIDDING')).toBe(false);
    });

    it('drops the registration phases when registration is switched off', async () => {
      const conference = await conferenceWith('legacy');
      expect((await phasesOf(conference)).has('REGISTRATION')).toBe(true);

      await setModules(conference.id, { studentRate: false, registration: false });

      const phases = await phasesOf(conference);
      expect(phases.has('REGISTRATION')).toBe(false);
      expect(phases.has('EARLY_PRICE')).toBe(false);
    });
  });

  describe('changing phases', () => {
    it('sets dates on a new conference and shows them in the older fields too', async () => {
      const conference = await conferenceWith('default');
      const opens = inDays(1).toISOString();
      const closes = inDays(30).toISOString();
      const reviews = inDays(60).toISOString();

      const res = await write(conference, {
        version: 0,
        phases: [
          { kind: 'SUBMISSION', opensAt: opens, closesAt: closes },
          { kind: 'REVIEW', closesAt: reviews },
        ],
      });

      expect(res.status).toBe(200);
      expect(res.body.version).toBe(1);
      expect(res.body.phases).toEqual([
        { kind: 'SUBMISSION', opensAt: opens, closesAt: closes },
        { kind: 'REVIEW', opensAt: null, closesAt: reviews },
      ]);

      const old = await request(app.getHttpServer())
        .get(`/api/v1/conferences/${conference.id}`)
        .set('Cookie', organizer.cookie);
      expect(old.body).toMatchObject({
        cfpOpensAt: opens,
        cfpClosesAt: closes,
        reviewDueAt: reviews,
        version: 1,
      });
    });

    it('leaves alone the phases and dates that are not sent', async () => {
      const conference = await conferenceWith('legacy');
      const before = await phasesOf(conference);
      const closes = inDays(5).toISOString();

      const res = await write(conference, {
        version: 0,
        phases: [{ kind: 'SUBMISSION', closesAt: closes }],
      });
      expect(res.status).toBe(200);

      const after = await phasesOf(conference);
      expect(after.get('SUBMISSION')).toEqual({
        kind: 'SUBMISSION',
        opensAt: before.get('SUBMISSION')!.opensAt,
        closesAt: closes,
      });
      expect(after.get('REVIEW')).toEqual(before.get('REVIEW'));
      expect(after.get('REGISTRATION')).toEqual(before.get('REGISTRATION'));
    });

    it('removes a phase whose only date is cleared', async () => {
      const conference = await conferenceWith('legacy');

      const res = await write(conference, {
        version: 0,
        phases: [{ kind: 'DECISION', closesAt: null }],
      });

      expect(res.status).toBe(200);
      expect((res.body.phases as Phase[]).some((phase) => phase.kind === 'DECISION')).toBe(false);
    });

    it('writes the registration deadline to both of its old homes', async () => {
      const conference = await conferenceWith('legacy');
      const deadline = inDays(70).toISOString();
      const early = inDays(35).toISOString();

      const res = await write(conference, {
        version: 0,
        phases: [
          { kind: 'REGISTRATION', closesAt: deadline },
          { kind: 'EARLY_PRICE', closesAt: early },
        ],
      });
      expect(res.status).toBe(200);

      const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
      expect(stored.registrationDueAt!.toISOString()).toBe(deadline);
      expect(stored.feeSchedule).toMatchObject({
        registrationDeadlineAt: deadline,
        earlyBirdEndsAt: early,
        // The rest of the fee schedule is untouched.
        currency: 'USD',
        additionalPaperMinor: 5000,
      });
    });

    it('works under the restricted database role and is written to the audit log', async () => {
      const conference = await conferenceWith('default');
      const closes = inDays(20).toISOString();

      const res = await asApiRole(() =>
        write(conference, { version: 0, phases: [{ kind: 'SUBMISSION', closesAt: closes }] }),
      );
      expect(res.status).toBe(200);
      expect(res.body.phases).toEqual([{ kind: 'SUBMISSION', opensAt: null, closesAt: closes }]);

      const entry = await prisma.auditLog.findFirstOrThrow({
        where: { conferenceId: conference.id, action: 'conference.phases_updated' },
      });
      expect(entry.actorUserId).toBe(organizer.userId);
      expect(entry.diff).toMatchObject({
        before: [],
        after: [{ kind: 'SUBMISSION', closesAt: closes }],
      });
    });

    it('refuses a change based on an old version', async () => {
      const conference = await conferenceWith('default');
      const first = {
        version: 0,
        phases: [{ kind: 'REVIEW', closesAt: inDays(10).toISOString() }],
      };
      expect((await write(conference, first)).status).toBe(200);

      const second = await write(conference, first);
      expect(second.status).toBe(409);
    });

    it('refuses a phase whose module is off', async () => {
      const conference = await conferenceWith('default');

      const res = await write(conference, {
        version: 0,
        phases: [{ kind: 'REGISTRATION', closesAt: inDays(10).toISOString() }],
      });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('MODULE_OFF');
    });

    it('refuses an opening date on a phase that only has a deadline', async () => {
      const conference = await conferenceWith('default');

      const res = await write(conference, {
        version: 0,
        phases: [
          { kind: 'REVIEW', opensAt: inDays(1).toISOString(), closesAt: inDays(10).toISOString() },
        ],
      });

      expect(res.status).toBe(422);
    });

    it('refuses a phase that would close before it opens', async () => {
      const conference = await conferenceWith('legacy');

      // Only the closing date is sent; it is checked against the stored opening date.
      const res = await write(conference, {
        version: 0,
        phases: [{ kind: 'SUBMISSION', closesAt: inDays(-90).toISOString() }],
      });

      expect(res.status).toBe(422);
    });

    it('refuses the same phase sent twice, and an unknown phase', async () => {
      const conference = await conferenceWith('default');
      const closesAt = inDays(10).toISOString();

      const twice = await write(conference, {
        version: 0,
        phases: [
          { kind: 'REVIEW', closesAt },
          { kind: 'REVIEW', closesAt },
        ],
      });
      const unknown = await write(conference, {
        version: 0,
        phases: [{ kind: 'BANQUET', closesAt }],
      });

      expect(twice.status).toBe(400);
      expect(unknown.status).toBe(400);
    });

    it('lets an author read the dates but not change them', async () => {
      const conference = await conferenceWith('legacy');

      const seen = await asApiRole(() => read(conference, author.cookie));
      expect(seen.status).toBe(200);
      expect(seen.body.phases.length).toBeGreaterThan(0);

      const changed = await write(
        conference,
        { version: 0, phases: [{ kind: 'REVIEW', closesAt: inDays(10).toISOString() }] },
        author.cookie,
      );
      expect(changed.status).toBe(403);
    });
  });

  it('gives the same status from the database rule as from the code', async () => {
    const shapes: ConferenceOverrides[] = [
      { status: 'CFP_OPEN', cfpOpensAt: inDays(-5), cfpClosesAt: inDays(5) },
      { status: 'CFP_OPEN', cfpOpensAt: inDays(-10), cfpClosesAt: inDays(-1) },
      { status: 'CFP_OPEN', cfpOpensAt: inDays(2), cfpClosesAt: inDays(9) },
      { status: 'CFP_OPEN', cfpOpensAt: null, cfpClosesAt: inDays(9) },
      { status: 'CFP_OPEN', cfpOpensAt: null, cfpClosesAt: null },
      { status: 'DRAFT', cfpOpensAt: inDays(-5), cfpClosesAt: inDays(5) },
      { status: 'CFP_CLOSED', cfpOpensAt: inDays(-5), cfpClosesAt: inDays(5) },
    ];

    for (const shape of shapes) {
      const conference = await conferenceWith('default', shape);
      const stored = await prisma.conference.findUniqueOrThrow({
        where: { id: conference.id },
        include: { phases: true },
      });

      const [fromDatabase] = await prisma.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM app_resolve_conference_by_author_join_token(
          ${stored.authorJoinToken}::uuid
        )
      `;

      expect(fromDatabase?.status).toBe(effectiveConferenceStatus(submissionWindowOf(stored)));
    }
  });

  it('is part of what the API and the worker load for a conference', async () => {
    const conference = await conferenceWith('legacy');
    const stored = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });

    const runtime = await withTenantContext({}, (tx) => loadConferenceRuntime(tx, conference.id));

    expect(phaseOf(runtime!, 'REVIEW')?.closesAt).toEqual(stored.reviewDueAt);
    expect(phaseOf(runtime!, 'SUBMISSION')?.opensAt).toEqual(stored.cfpOpensAt);
    expect(phaseOf(runtime!, 'BIDDING')).toBeNull();
  });
});
