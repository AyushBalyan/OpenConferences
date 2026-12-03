import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import request from 'supertest';
import { getConfig } from '@openconferences/config/env';
import { prisma, generateId, withTenantContext } from '@openconferences/db';
import { AppModule } from '../../src/app.module.ts';
import { APP_FILTER } from '@nestjs/core';
import { ProblemExceptionFilter } from '../../src/common/filters/problem-exception.filter.ts';
import {
  MockPaymentProvider,
  resetMockPaymentProvider,
} from '../../src/billing/mock-payment.provider.ts';
import { PaymentProviderRegistry } from '../../src/billing/payment-provider.registry.ts';
import { REDIS_CLIENT } from '../../src/redis/redis.module.ts';
import { InvoicesService } from '../../src/billing/invoices.service.ts';
import { RegistrationsService } from '../../src/billing/registrations.service.ts';
import { ensureNotificationTemplates } from '../helpers/notifications';

const config = getConfig();

const EARLY = 1_800_000;
const REGULAR = 2_200_000;
const FUTURE = '2099-01-01T23:59:59.000Z';
const PAST = '2020-01-01T00:00:00.000Z';
const feeSchedule = (earlyBirdEndsAt: string) => ({
  currency: 'INR',
  earlyBirdEndsAt,
  registrationDeadlineAt: '2099-12-31T23:59:59.000Z',
  matrix: {
    REGULAR: { EARLY, REGULAR },
    STUDENT: { EARLY: 1_000_000, REGULAR: 1_300_000 },
  },
});

/**
 * The early rate ends at its date and time for everyone. Opening a checkout
 * before the date used to keep the early amount payable until the payment
 * deadline; it no longer does.
 */
describe('The early rate ends at its date', () => {
  let app: INestApplication;
  let mockProvider: MockPaymentProvider;
  let authorCookie = '';
  let authorId = '';
  const orgId = generateId();
  const confId = generateId();
  const trackId = generateId();

  const base = (paperId: string) => `/api/v1/conferences/${confId}/papers/${paperId}/registration`;
  const view = async (paperId: string) =>
    (await request(app.getHttpServer()).get(base(paperId)).set('Cookie', authorCookie).expect(200))
      .body;
  const startPayment = async (paperId: string) =>
    (
      await request(app.getHttpServer())
        .post(`${base(paperId)}/payment`)
        .set('Cookie', authorCookie)
        .set('Idempotency-Key', generateId())
        .send({})
        .expect(200)
    ).body as { orderId: string; paymentId: string; amountMinor: number };
  const complete = async (orderId: string) => {
    const payload = mockProvider.buildCaptureWebhook(orderId, `pay_early_${generateId()}`);
    const signature = mockProvider.signWebhookPayload(Buffer.from(JSON.stringify(payload)));
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', signature)
      .set('Content-Type', 'application/json')
      .send(payload as object)
      .expect(201);
  };
  /** Moves the conference's early-bird date, as if time had passed. */
  const setConferenceEarlyDate = (earlyBirdEndsAt: string) =>
    prisma.conference.update({
      where: { id: confId },
      data: { feeSchedule: feeSchedule(earlyBirdEndsAt) },
    });
  const stored = (paperId: string) =>
    prisma.registration.findFirstOrThrow({ where: { paperId }, include: { payments: true } });

  /** An accepted paper of the author, with its registration opened and billing details saved. */
  async function acceptedPaper(title: string): Promise<string> {
    const paperId = generateId();
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId: orgId,
          conferenceId: confId,
          trackId,
          submittedById: authorId,
          title,
          abstract: 'Abstract',
          keywords: ['billing'],
          status: 'DECISION_MADE',
          authorships: {
            create: {
              id: generateId(),
              userId: authorId,
              order: 1,
              isCorresponding: true,
              fullName: 'Early Author',
              affiliation: 'Early Rate University',
              email: `${paperId}@example.com`,
            },
          },
        },
      });
      const roundId = generateId();
      await tx.reviewRound.create({
        data: { id: roundId, organizationId: orgId, conferenceId: confId, paperId, roundNumber: 1 },
      });
      await tx.decision.create({
        data: {
          id: generateId(),
          organizationId: orgId,
          conferenceId: confId,
          paperId,
          roundId,
          decidedById: authorId,
          outcome: 'ACCEPT',
          notifiedAt: new Date(),
        },
      });
      await tx.registration.create({
        data: {
          id: generateId(),
          organizationId: orgId,
          conferenceId: confId,
          paperId,
          audience: 'REGULAR',
          amountDueMinor: 0,
          currency: 'INR',
          status: 'PENDING',
          deadlineAt: new Date('2099-12-31T23:59:59.000Z'),
        },
      });
    });
    await request(app.getHttpServer())
      .post(base(paperId))
      .set('Cookie', authorCookie)
      .send({ billingName: 'Early Author', billingAddress: '1 Early Road', audience: 'REGULAR' })
      .expect(201);
    return paperId;
  }

  beforeAll(async () => {
    resetMockPaymentProvider();
    await ensureNotificationTemplates();
    const cache = new Map<string, string>();
    const moduleRef = await Test.createTestingModule({
      imports: [LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }), AppModule],
      providers: [{ provide: APP_FILTER, useClass: ProblemExceptionFilter }],
    })
      .overrideProvider(InvoicesService)
      .useValue({ generateInvoice: vi.fn().mockResolvedValue(undefined) })
      .overrideProvider(REDIS_CLIENT)
      .useValue({
        get: async (key: string) => cache.get(key) ?? null,
        set: async (key: string, value: string) => {
          cache.set(key, value);
          return 'OK';
        },
        del: async (key: string) => Number(cache.delete(key)),
        incr: async (key: string) => {
          const n = Number(cache.get(key) ?? 0) + 1;
          cache.set(key, String(n));
          return n;
        },
        expire: async () => 1,
        ttl: async () => 60,
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    await app.init();
    await prisma.$executeRawUnsafe(
      'GRANT SELECT, INSERT ON TABLE pgboss.job TO openconferences_api',
    );
    await prisma.$executeRawUnsafe('GRANT SELECT ON TABLE pgboss.queue TO openconferences_api');
    mockProvider = app.get(PaymentProviderRegistry).getMockProvider();

    const email = `early-author-${Date.now()}@example.com`;
    const password = 'TestPassword123!';
    const { hashPassword } = await import('better-auth/crypto');
    authorId = generateId();
    await prisma.user.create({
      data: {
        id: authorId,
        email,
        name: 'Early Author',
        emailVerified: true,
        accounts: {
          create: {
            id: generateId(),
            accountId: authorId,
            providerId: 'credential',
            password: await hashPassword(password),
          },
        },
      },
    });
    const signIn = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in/email')
      .set('Origin', config.api.corsOrigins[0] ?? 'http://localhost:3000')
      .send({ email, password })
      .expect(200);
    const setCookie = signIn.headers['set-cookie'];
    authorCookie = (Array.isArray(setCookie) ? setCookie : [setCookie])
      .map((cookie) => cookie?.split(';')[0])
      .filter(Boolean)
      .join('; ');

    await withTenantContext({}, async (tx) => {
      await tx.organization.create({
        data: { id: orgId, slug: `org-early-${Date.now()}`, name: 'Early Org' },
      });
      await tx.conference.create({
        data: {
          id: confId,
          organizationId: orgId,
          slug: 'early-conf',
          name: 'Early Rate Conf',
          authorJoinToken: generateId(),
          status: 'FINALIZATION',
          feeSchedule: feeSchedule(FUTURE),
          registrationDueAt: new Date('2099-12-31T23:59:59.000Z'),
        },
      });
      await tx.track.create({
        data: {
          id: trackId,
          conferenceId: confId,
          organizationId: orgId,
          slug: 'main',
          name: 'Main',
        },
      });
      await tx.membership.create({
        data: {
          id: generateId(),
          userId: authorId,
          organizationId: orgId,
          conferenceId: confId,
          scope: 'CONFERENCE',
          roles: { create: { id: generateId(), role: 'AUTHOR' } },
        },
      });
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('charges the regular rate after the date, even though a checkout was opened before it', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Opened early, paid late');

    // Before the date: the checkout is opened at the early rate, and left unfinished.
    const early = await startPayment(paperId);
    expect(early.amountMinor).toBe(EARLY);
    expect((await view(paperId)).lockedTiming).toBe('EARLY');

    // The early-bird date passes.
    await setConferenceEarlyDate(PAST);

    // The registration no longer shows a fixed early rate, and quotes the regular one.
    const after = await view(paperId);
    expect(after.lockedTiming).toBeNull();
    expect(after.paymentQuote).toMatchObject({ amountMinor: REGULAR, timing: 'REGULAR' });

    // The unfinished early checkout is gone, and a new one is at the regular rate.
    const regular = await startPayment(paperId);
    expect(regular.orderId).not.toBe(early.orderId);
    expect(regular.amountMinor).toBe(REGULAR);
    await complete(regular.orderId);

    const paid = await stored(paperId);
    expect(paid).toMatchObject({
      status: 'PAID',
      lockedTiming: 'REGULAR',
      amountDueMinor: REGULAR,
    });
    expect(paid.payments.find((payment) => payment.providerOrderId === early.orderId)?.status).toBe(
      'FAILED',
    );
    expect(
      await prisma.auditLog.count({
        where: { action: 'registration.early_rate_ended', entityId: paid.id },
      }),
    ).toBe(1);
  });

  it('does the same when payment is started again without looking at the registration first', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Straight to pay');
    expect((await startPayment(paperId)).amountMinor).toBe(EARLY);
    await setConferenceEarlyDate(PAST);
    expect((await startPayment(paperId)).amountMinor).toBe(REGULAR);
  });

  it('ends a date extended for one paper at that date too', async () => {
    // The conference's own early-bird date has passed; this paper was given a later one.
    await setConferenceEarlyDate(PAST);
    const paperId = await acceptedPaper('Extended');
    await prisma.registration.updateMany({
      where: { paperId },
      data: { earlyBirdExtendedUntil: new Date(FUTURE) },
    });
    expect((await startPayment(paperId)).amountMinor).toBe(EARLY);

    // The extended date passes.
    await prisma.registration.updateMany({
      where: { paperId },
      data: { earlyBirdExtendedUntil: new Date(PAST) },
    });
    expect((await view(paperId)).lockedTiming).toBeNull();
    expect((await startPayment(paperId)).amountMinor).toBe(REGULAR);
  });

  it('asks for the difference when an early checkout is completed after the date', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Window left open');
    const early = await startPayment(paperId);
    expect(early.amountMinor).toBe(EARLY);

    // The date passes, and the payment window that was left open is completed.
    await setConferenceEarlyDate(PAST);
    await complete(early.orderId);

    const partly = await stored(paperId);
    expect(partly).toMatchObject({
      status: 'ADDITIONAL_PAYMENT_REQUIRED',
      lockedTiming: 'REGULAR',
      amountDueMinor: REGULAR,
    });

    // The rest is the difference between the two rates, and paying it settles the registration.
    const rest = await startPayment(paperId);
    expect(rest.amountMinor).toBe(REGULAR - EARLY);
    await complete(rest.orderId);
    expect((await stored(paperId)).status).toBe('PAID');
  });

  it('asks for the difference when a checkout already dropped is completed all the same', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Dropped, then completed');
    const early = await startPayment(paperId);

    // The date passes and the author looks at the registration: the early checkout is dropped.
    await setConferenceEarlyDate(PAST);
    expect((await view(paperId)).lockedTiming).toBeNull();

    // The payment window was still open, and is completed.
    await complete(early.orderId);
    expect(await stored(paperId)).toMatchObject({
      status: 'ADDITIONAL_PAYMENT_REQUIRED',
      lockedTiming: 'REGULAR',
      amountDueMinor: REGULAR,
    });
    const rest = await startPayment(paperId);
    expect(rest.amountMinor).toBe(REGULAR - EARLY);
    await complete(rest.orderId);
    expect((await stored(paperId)).status).toBe('PAID');
  });

  it('ends it when the organisers read their list, so no early amount is shown as due', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Seen in the list');
    await startPayment(paperId);
    await setConferenceEarlyDate(PAST);

    const list = await app
      .get(RegistrationsService)
      .listRegistrations(authorId, confId, ['ORGANIZER'], { limit: 100 });
    const row = list.data.find((item) => item.paperId === paperId);
    expect(row).toMatchObject({ status: 'PENDING', lockedTiming: null, amountDueMinor: 0 });
  });

  it('leaves a registration paid at the early rate before the date as it is', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Paid in time');
    const early = await startPayment(paperId);
    await complete(early.orderId);
    await setConferenceEarlyDate(PAST);

    const after = await view(paperId);
    expect(after).toMatchObject({ status: 'PAID', lockedTiming: 'EARLY', amountDueMinor: EARLY });
  });

  it('keeps the early rate fixed while the date has not been reached', async () => {
    await setConferenceEarlyDate(FUTURE);
    const paperId = await acceptedPaper('Still early');
    const first = await startPayment(paperId);
    const again = await view(paperId);
    expect(again.lockedTiming).toBe('EARLY');
    // The same checkout is given back, at the same price.
    expect(await startPayment(paperId)).toMatchObject({
      orderId: first.orderId,
      amountMinor: EARLY,
    });
  });
});
