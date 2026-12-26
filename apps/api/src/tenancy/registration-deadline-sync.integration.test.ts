import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient, type Prisma } from '@openconferences/db';
import { assertLocalDatabaseUrl } from '../../../../infra/testing/local-test-target.mjs';
import { ConferenceService } from './conference.service';

const runtime = vi.hoisted(() => ({ client: null as PrismaClient | null }));
vi.mock('@openconferences/db', async (original) => {
  const actual = await original<typeof import('@openconferences/db')>();
  return {
    ...actual,
    // Same tenant context as production: restricted API role with RLS settings.
    withTenantContext: async (
      ctx: { userId: string; conferenceId: string; organizationId?: string },
      callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => {
      if (!runtime.client) throw new Error('Test database not initialized');
      return runtime.client.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe('SET LOCAL ROLE openconferences_api');
          await tx.$queryRaw`SELECT set_config('app.current_user_id', ${ctx.userId}, true), set_config('app.current_conference_id', ${ctx.conferenceId}, true), set_config('app.current_org_id', ${ctx.organizationId ?? ''}, true)`;
          return callback(tx);
        },
        { timeout: 10000 },
      );
    },
  };
});

// Explicit opt-in only, and only a loopback *_test database. Never the app DATABASE_URL.
const url = process.env.REGISTRATIONS_TEST_DATABASE_URL;
if (url) assertLocalDatabaseUrl(url);

const DAY = 86_400_000;

describe.skipIf(!url)('conference registration deadline changes reach open registrations', () => {
  const db = new PrismaClient({
    datasourceUrl: url ?? 'postgresql://unused@127.0.0.1:1/unused_test',
  });
  const orgId = randomUUID();
  const conferenceId = randomUUID();
  const organizerId = randomUUID();
  const trackId = randomUUID();
  const tag = randomUUID().slice(0, 8).toUpperCase();

  const oldDue = new Date('2026-12-11T18:29:00.000Z');
  const newDue = new Date('2026-12-15T05:29:00.000Z');

  const fixtures = [
    { key: 'onDefault', status: 'PENDING', deadline: oldDue },
    { key: 'openedUnderOlderDefault', status: 'PENDING', deadline: new Date(+oldDue - 3 * DAY) },
    { key: 'additional', status: 'ADDITIONAL_PAYMENT_REQUIRED', deadline: oldDue },
    { key: 'extendedPastNew', status: 'PENDING', deadline: new Date(+newDue + 5 * DAY) },
    { key: 'paid', status: 'PAID', deadline: oldDue },
    { key: 'discarded', status: 'DISCARDED_NONPAYMENT', deadline: oldDue },
  ].map((row, index) => ({
    ...row,
    id: randomUUID(),
    paperId: randomUUID(),
    code: `${tag}-${index + 1}`,
  }));

  const audit = vi.fn();
  const lifecycle = { deriveStatus: (conference: { status: string }) => conference.status };
  const conferences = new ConferenceService({ log: audit } as never, lifecycle as never);

  const deadlines = async () => {
    const rows = await db.registration.findMany({ where: { conferenceId } });
    return Object.fromEntries(
      rows.map((row) => [
        fixtures.find((fixture) => fixture.id === row.id)!.key,
        row.deadlineAt.toISOString(),
      ]),
    );
  };

  beforeAll(async () => {
    runtime.client = db;
    await db.$transaction(async (tx) => {
      await tx.organization.create({ data: { id: orgId, name: 'Deadline sync', slug: orgId } });
      await tx.conference.create({
        data: {
          id: conferenceId,
          organizationId: orgId,
          name: 'Deadline sync',
          slug: conferenceId,
          authorJoinToken: randomUUID(),
          registrationDueAt: oldDue,
        },
      });
      await tx.track.create({
        data: { id: trackId, organizationId: orgId, conferenceId, name: 'Track', slug: trackId },
      });
      await tx.user.create({
        data: { id: organizerId, name: 'Organizer', email: `${organizerId}@example.test` },
      });
      const membershipId = randomUUID();
      await tx.membership.create({
        data: {
          id: membershipId,
          userId: organizerId,
          organizationId: orgId,
          conferenceId,
          scope: 'CONFERENCE',
        },
      });
      await tx.roleGrant.create({ data: { id: randomUUID(), membershipId, role: 'ORGANIZER' } });
      for (const row of fixtures) {
        await tx.paper.create({
          data: {
            id: row.paperId,
            organizationId: orgId,
            conferenceId,
            trackId,
            submittedById: organizerId,
            title: row.key,
            abstract: 'Abstract',
            keywords: [],
            submissionNumber: row.code,
            status: 'DECISION_MADE',
          },
        });
        await tx.registration.create({
          data: {
            id: row.id,
            organizationId: orgId,
            conferenceId,
            paperId: row.paperId,
            audience: 'REGULAR',
            status: row.status as 'PENDING',
            amountDueMinor: 20000,
            currency: 'USD',
            deadlineAt: row.deadline,
          },
        });
      }
    });
  });

  afterAll(async () => {
    try {
      await db.$transaction(async (tx) => {
        await tx.registration.deleteMany({ where: { conferenceId } });
        await tx.paper.deleteMany({ where: { conferenceId } });
        await tx.track.deleteMany({ where: { conferenceId } });
        await tx.membership.deleteMany({ where: { conferenceId } });
        await tx.conference.deleteMany({ where: { id: conferenceId } });
        await tx.user.deleteMany({ where: { id: organizerId } });
        await tx.organization.deleteMany({ where: { id: orgId } });
      });
    } finally {
      runtime.client = null;
      await db.$disconnect();
    }
  });

  it('moves unpaid registrations to the new due date and keeps later extensions', async () => {
    await conferences.updateSettings(
      organizerId,
      conferenceId,
      { registrationDueAt: newDue.toISOString() },
      ['ORGANIZER'],
    );

    expect(await deadlines()).toEqual({
      onDefault: newDue.toISOString(),
      openedUnderOlderDefault: newDue.toISOString(),
      additional: newDue.toISOString(),
      extendedPastNew: new Date(+newDue + 5 * DAY).toISOString(),
      paid: oldDue.toISOString(),
      discarded: oldDue.toISOString(),
    });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'registration.deadlines_synced',
        diff: { deadlineAt: newDue.toISOString(), registrations: 3 },
      }),
    );
  });

  it('moves registrations on the current default earlier when the due date is brought forward', async () => {
    const earlier = new Date(+newDue - 2 * DAY);
    await conferences.updateSettings(
      organizerId,
      conferenceId,
      { registrationDueAt: earlier.toISOString() },
      ['ORGANIZER'],
    );

    const result = await deadlines();
    expect(result.onDefault).toBe(earlier.toISOString());
    expect(result.additional).toBe(earlier.toISOString());
    expect(result.extendedPastNew).toBe(new Date(+newDue + 5 * DAY).toISOString());
  });

  it('syncs the redesigned registration phase without changing settled rows or later extensions', async () => {
    const { version } = await db.conference.findUniqueOrThrow({ where: { id: conferenceId } });
    await conferences.setPhases(
      organizerId,
      conferenceId,
      { version, phases: [{ kind: 'REGISTRATION', closesAt: newDue.toISOString() }] },
      ['ORGANIZER'],
    );
    const rows = await deadlines();
    expect(rows.onDefault).toBe(newDue.toISOString());
    expect(rows.additional).toBe(newDue.toISOString());
    expect(rows.paid).toBe(oldDue.toISOString());
    expect(rows.extendedPastNew).toBe(new Date(+newDue + 5 * DAY).toISOString());
  });

  it('blocks paper changes after completion while keeping records accessible', async () => {
    await db.conference.update({ where: { id: conferenceId }, data: { status: 'COMPLETED' } });
    const where = { id: fixtures[0]!.paperId };
    await expect(db.paper.update({ where, data: { title: 'Closed edit' } })).rejects.toThrow(
      /Conference closed/,
    );
    expect((await db.paper.findUniqueOrThrow({ where })).title).not.toBe('Closed edit');
  });
});
