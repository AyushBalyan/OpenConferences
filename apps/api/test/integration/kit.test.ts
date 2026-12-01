import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as db from '@openconferences/db';
import {
  asApiRole,
  bootTestApp,
  completeReview,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
} from '../kit/index.ts';

describe('Test kit', () => {
  let app: INestApplication;
  let organizationId = '';
  let organizerCookie = '';
  let organizerId = '';

  beforeAll(async () => {
    app = await bootTestApp();
    const organization = await createOrganization();
    organizationId = organization.id;
    const organizer = await createUserWithSession(
      app,
      `kit-organizer-${uniqueSuffix()}@example.com`,
      'Kit Organizer',
      { twoFactorEnabled: true },
    );
    organizerCookie = organizer.cookie;
    organizerId = organizer.userId;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates a default conference that the API serves with nothing configured', async () => {
    const conference = await createConference({ organizationId });
    await grantRoles({
      userId: organizerId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/conferences/${conference.id}`)
      .set('Cookie', organizerCookie);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(conference.id);
    expect(res.body.cfpOpensAt).toBeNull();
    expect(res.body.registrationDueAt).toBeNull();
    expect(res.body.blindingMode).toBe('DOUBLE');
  });

  it('creates a legacy conference shaped like a live one', async () => {
    const conference = await createConference({ organizationId, preset: 'legacy' });
    await grantRoles({
      userId: organizerId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/conferences/${conference.id}`)
      .set('Cookie', organizerCookie);

    expect(res.status).toBe(200);
    expect(res.body.blindingMode).toBe('SINGLE');
    expect(res.body.cfpClosesAt).not.toBeNull();
    expect(res.body.feeSchedule.matrix.REGULAR.EARLY).toBe(12500);
    // The registration deadline is held twice with different values, as in production.
    expect(res.body.registrationDueAt).not.toBeNull();
    expect(res.body.feeSchedule.registrationDeadlineAt).not.toBe(res.body.registrationDueAt);
  });

  it('lets an override win over the preset', async () => {
    const conference = await createConference({
      organizationId,
      preset: 'legacy',
      overrides: { blindingMode: 'OPEN', name: 'Overridden' },
    });
    const row = await db.prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });

    expect(row.blindingMode).toBe('OPEN');
    expect(row.name).toBe('Overridden');
    expect(conference.name).toBe('Overridden');
  });

  it('runs tenant transactions as the restricted API role only inside asApiRole', async () => {
    const currentRole = () =>
      db.withTenantContext({}, async (tx) => {
        const rows = await tx.$queryRaw<Array<{ role: string }>>`SELECT current_user::text AS role`;
        return rows[0]?.role;
      });

    expect(await asApiRole(currentRole)).toBe('openconferences_api');
    expect(await currentRole()).not.toBe('openconferences_api');
  });

  it('builds a review with every part filled in', () => {
    const review = completeReview({ recommendation: 'REJECT' });

    expect(Object.keys(review.scores).sort()).toEqual(['clarity', 'originality', 'significance']);
    expect(review.recommendation).toBe('REJECT');
    expect(review.confidence).toBeGreaterThan(0);
    expect(review.commentsToAuthors.length).toBeGreaterThan(0);
  });
});
