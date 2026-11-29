import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generateId, prisma, withTenantContext } from '@openconferences/db';
import { processDiscardSweepJob } from '../../../worker/src/discard-sweep.ts';
import {
  createConference,
  createOrganization,
  legacyFeeSchedule,
  uniqueSuffix,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/**
 * The daily non-payment sweep. Off by default it only marks registrations as
 * overdue; papers are withdrawn only where a conference has switched that on.
 */
describe('Non-payment sweep', () => {
  let organizationId = '';
  let authorId = '';
  const send = vi.fn(async () => 'job');
  const boss = { send } as never;

  /** An accepted paper with a registration whose deadline passed `daysAgo` days ago. */
  async function unpaid(conference: TestConference, daysAgo: number, paidMinor = 0) {
    const paperId = generateId();
    const registrationId = generateId();
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: authorId,
          title: `Unpaid ${uniqueSuffix()}`,
          abstract: 'Abstract',
          keywords: ['payment'],
          status: 'DECISION_MADE',
          submittedAt: new Date(),
        },
      });
      await tx.authorship.create({
        data: {
          id: generateId(),
          paperId,
          userId: authorId,
          fullName: 'Unpaid Author',
          email: `unpaid-${uniqueSuffix()}@example.com`,
          order: 1,
          isCorresponding: true,
        },
      });
      await tx.registration.create({
        data: {
          id: registrationId,
          organizationId,
          conferenceId: conference.id,
          paperId,
          userId: authorId,
          status: 'PENDING',
          audience: 'REGULAR',
          amountDueMinor: 15000,
          currency: 'USD',
          deadlineAt: new Date(Date.now() - daysAgo * DAY_MS),
        },
      });
      if (paidMinor > 0) {
        await tx.payment.create({
          data: {
            id: generateId(),
            organizationId,
            registrationId,
            provider: 'mock',
            status: 'CAPTURED',
            kind: 'INITIAL',
            amountMinor: paidMinor,
            currency: 'USD',
          },
        });
      }
    });
    return { paperId, registrationId };
  }

  const state = async (ids: { paperId: string; registrationId: string }) => ({
    registration: await prisma.registration.findUniqueOrThrow({
      where: { id: ids.registrationId },
    }),
    paper: await prisma.paper.findUniqueOrThrow({ where: { id: ids.paperId } }),
  });

  beforeAll(async () => {
    organizationId = (await createOrganization()).id;
    authorId = generateId();
    await prisma.user.create({
      data: { id: authorId, email: `nonpayment-${uniqueSuffix()}@example.com`, name: 'Author' },
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('only marks overdue where withdrawal is off, which is every existing conference', async () => {
    const conference = await createConference({ organizationId, preset: 'legacy' });
    const overdue = await unpaid(conference, 30);
    const inGrace = await unpaid(conference, 2);
    const paid = await unpaid(conference, 30, 15000);

    await processDiscardSweepJob(boss, { conferenceId: conference.id });

    const late = await state(overdue);
    expect(late.registration.overdueAt).not.toBeNull();
    expect(late.registration.status).toBe('PENDING');
    expect(late.paper.status).toBe('DECISION_MADE');
    expect((await state(inGrace)).registration.overdueAt).toBeNull();
    expect((await state(paid)).registration.overdueAt).toBeNull();
    expect(send).not.toHaveBeenCalled();

    // Running again changes nothing.
    const first = late.registration.overdueAt;
    await processDiscardSweepJob(boss, { conferenceId: conference.id });
    expect((await state(overdue)).registration.overdueAt).toEqual(first);
  });

  it('withdraws the paper and tells the author where the conference switched it on', async () => {
    const conference = await createConference({
      organizationId,
      preset: 'legacy',
      overrides: {
        settings: {
          'submission.maxPapersPerCorrespondingAuthor': 2,
          'registration.withdrawUnpaidPapers': true,
        },
      },
    });
    const overdue = await unpaid(conference, 30);

    const result = await processDiscardSweepJob(boss, { conferenceId: conference.id });

    expect(result.withdrawn).toBe(1);
    const after = await state(overdue);
    expect(after.registration.status).toBe('DISCARDED_NONPAYMENT');
    expect(after.paper.status).toBe('WITHDRAWN_NONPAYMENT');
    expect(
      await prisma.auditLog.count({
        where: { entityId: overdue.registrationId, action: 'registration.discarded_nonpayment' },
      }),
    ).toBe(1);
    expect(
      await prisma.notificationLog.count({
        where: { relatedEntityId: overdue.registrationId, templateKey: 'registration.discarded' },
      }),
    ).toBe(1);
  });

  it('leaves a conference with registration off alone', async () => {
    const conference = await createConference({
      organizationId,
      overrides: { feeSchedule: legacyFeeSchedule() },
    });
    const overdue = await unpaid(conference, 30);

    await processDiscardSweepJob(boss, { conferenceId: conference.id });

    expect((await state(overdue)).registration.overdueAt).toBeNull();
  });
});
