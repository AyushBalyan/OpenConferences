import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma, withTenantContext } from '@openconferences/db';
import { STANDARD_REVIEW_FORM, reviewFormDefinitionSchema } from '@openconferences/schemas';
import {
  asApiRole,
  bootTestApp,
  completeReview,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
  type TestConference,
} from '../kit/index.ts';

/** What a conference asks its reviewers, as numbered versions. */
describe('Review form', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let organizer = { userId: '', cookie: '' };
  let reviewer = { userId: '', cookie: '' };
  let admin = { userId: '', cookie: '' };

  const form = (conferenceId: string, cookie: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/conferences/${conferenceId}/review-form`)
      .set('Cookie', cookie);

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    conference = await createConference({
      organizationId,
      overrides: { reviewDueAt: new Date(Date.now() + 30 * 86_400_000) },
    });
    const person = (label: string, twoFactorEnabled: boolean) =>
      createUserWithSession(app, `form-${label}-${uniqueSuffix()}@example.com`, `Form ${label}`, {
        twoFactorEnabled,
      });
    organizer = await person('organizer', true);
    reviewer = await person('reviewer', false);
    admin = await person('admin', true);
    const conferenceId = conference.id;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId,
      roles: ['ORGANIZER'],
    });
    await grantRoles({
      userId: reviewer.userId,
      organizationId,
      conferenceId,
      roles: ['REVIEWER'],
    });
    await grantRoles({ userId: admin.userId, organizationId, roles: ['ORG_ADMIN'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('gives every conference version 1, the standard form', async () => {
    const res = await form(conference.id, organizer.cookie);

    expect(res.status).toBe(200);
    expect(res.body.version).toBe(1);
    expect(res.body.definition).toEqual(STANDARD_REVIEW_FORM);
  });

  it('holds the same standard form in the database as in the code', async () => {
    const [row] = await prisma.$queryRaw<{ form: unknown }[]>`
      SELECT app_standard_review_form() AS form
    `;

    expect(reviewFormDefinitionSchema.parse(row?.form)).toEqual(STANDARD_REVIEW_FORM);
  });

  it('gives a conference created through the API its form, under the restricted role', async () => {
    const created = await asApiRole(() =>
      request(app.getHttpServer())
        .post('/api/v1/conferences')
        .set('Cookie', admin.cookie)
        .send({ organizationId, slug: `form-${uniqueSuffix()}`, name: 'Form Conference' }),
    );
    expect(created.status).toBe(201);

    const res = await asApiRole(() => form(created.body.id, admin.cookie));
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(1);
  });

  it('lets a reviewer read it', async () => {
    const res = await asApiRole(() => form(conference.id, reviewer.cookie));

    expect(res.status).toBe(200);
    expect(res.body.definition.criteria).toHaveLength(3);
  });

  it('never lets the API role change or remove a version', async () => {
    const attempt = (sql: string) =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE openconferences_api');
        await tx.$executeRawUnsafe(sql);
      });

    await expect(attempt(`UPDATE review_forms SET "version" = 2`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(attempt(`DELETE FROM review_forms`)).rejects.toThrow(/permission denied/);
  });

  it('stamps a new review with the form version it was written against', async () => {
    const paperId = generateId();
    await withTenantContext({}, (tx) =>
      tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: organizer.userId,
          title: 'Paper to review',
          abstract: 'Abstract',
          keywords: ['form'],
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      }),
    );
    const assigned = await request(app.getHttpServer())
      .post(`/api/v1/conferences/${conference.id}/papers/${paperId}/assignments`)
      .set('Cookie', organizer.cookie)
      .send({ reviewerUserId: reviewer.userId });
    expect(assigned.status).toBe(201);
    const assignment = await prisma.reviewerAssignment.findFirstOrThrow({ where: { paperId } });

    const saved = await request(app.getHttpServer())
      .put(`/api/v1/conferences/${conference.id}/assignments/${assignment.id}/review`)
      .set('Cookie', reviewer.cookie)
      .send(completeReview());

    expect(saved.status).toBe(200);
    expect(saved.body.formVersion).toBe(1);
  });
});
