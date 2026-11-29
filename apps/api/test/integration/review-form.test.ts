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

  /** A fresh paper assigned to the reviewer. Returns the assignment's review URL. */
  async function assignedReview(): Promise<string> {
    const paperId = generateId();
    await withTenantContext({}, (tx) =>
      tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: organizer.userId,
          title: `Paper ${uniqueSuffix()}`,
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
    return `/api/v1/conferences/${conference.id}/assignments/${assignment.id}/review`;
  }

  const save = (url: string, body: object) =>
    request(app.getHttpServer()).put(url).set('Cookie', reviewer.cookie).send(body);
  const submit = (url: string, version: number) =>
    request(app.getHttpServer())
      .post(`${url}/submit`)
      .set('Cookie', reviewer.cookie)
      .send({ version });
  const change = (body: object, cookie = organizer.cookie) =>
    request(app.getHttpServer())
      .put(`/api/v1/conferences/${conference.id}/review-form`)
      .set('Cookie', cookie)
      .send(body);

  describe('checking a review when it is submitted', () => {
    it('stamps a new review with the form version and accepts a complete one', async () => {
      const url = await assignedReview();

      const saved = await save(url, completeReview());
      expect(saved.status).toBe(200);
      expect(saved.body.formVersion).toBe(1);

      expect((await submit(url, saved.body.version)).status).toBe(200);
    });

    it('lets a draft be saved incomplete', async () => {
      const url = await assignedReview();

      const saved = await save(url, { scores: {}, version: 0 });

      expect(saved.status).toBe(200);
    });

    it.each([
      [
        'a missing score',
        { scores: { originality: 4, clarity: 4 } },
        /Score for Significance is required/,
      ],
      [
        'a score outside the range',
        { scores: { originality: 9, clarity: 4, significance: 4 } },
        /Score for Originality must be a whole number between 1 and 5/,
      ],
      [
        'a score that is not a whole number',
        { scores: { originality: 3.5, clarity: 4, significance: 4 } },
        /Score for Originality must be a whole number/,
      ],
      [
        'a score the form does not ask for',
        { scores: { originality: 4, clarity: 4, significance: 4, novelty: 5 } },
        /no criterion called novelty/,
      ],
      ['no recommendation', { recommendation: null }, /Recommendation is required/],
      ['no comments to authors', { commentsToAuthors: '  ' }, /Comments to authors are required/],
    ])('refuses %s, and says so', async (_label, overrides, message) => {
      const url = await assignedReview();
      const saved = await save(url, completeReview(overrides as never));
      expect(saved.status).toBe(200);

      const res = await submit(url, saved.body.version);

      expect(res.status).toBe(400);
      expect(res.body.detail).toMatch(message);
    });

    it('does not ask for confidence, because the standard form does not', async () => {
      const url = await assignedReview();
      const saved = await save(url, completeReview({ confidence: null as never }));

      expect((await submit(url, saved.body.version)).status).toBe(200);
    });
  });

  describe('changing the form', () => {
    const stricter = {
      ...STANDARD_REVIEW_FORM,
      criteria: [
        ...STANDARD_REVIEW_FORM.criteria,
        { key: 'reproducibility', label: 'Reproducibility', min: 1, max: 3, required: true },
      ],
      confidence: { required: true, min: 1, max: 5 },
    };

    it('adds a version, keeps the earlier one, and writes it to the audit log', async () => {
      const submittedUrl = await assignedReview();
      const first = await save(submittedUrl, completeReview());
      expect((await submit(submittedUrl, first.body.version)).status).toBe(200);
      const draftUrl = await assignedReview();
      const draft = await save(draftUrl, completeReview());

      const res = await change({ version: 1, definition: stricter });

      expect(res.status).toBe(200);
      expect(res.body.version).toBe(2);
      expect(res.body.definition.criteria).toHaveLength(4);
      const versions = await prisma.reviewForm.findMany({
        where: { conferenceId: conference.id },
        orderBy: { version: 'asc' },
      });
      expect(versions.map((row) => row.version)).toEqual([1, 2]);
      expect(versions[0]?.definition).toEqual(STANDARD_REVIEW_FORM);
      expect(
        await prisma.auditLog.count({
          where: { conferenceId: conference.id, action: 'conference.review_form_updated' },
        }),
      ).toBe(1);

      // The review that was already submitted keeps the version it answered.
      const submitted = await request(app.getHttpServer())
        .get(submittedUrl)
        .set('Cookie', reviewer.cookie);
      expect(submitted.body.formVersion).toBe(1);

      // The draft moves to the new form when it is next saved, and is then
      // held to it: the new criterion and confidence are both required.
      const resaved = await save(
        draftUrl,
        completeReview({ version: draft.body.version, confidence: null as never }),
      );
      expect(resaved.body.formVersion).toBe(2);
      const refused = await submit(draftUrl, resaved.body.version);
      expect(refused.status).toBe(400);
      expect(refused.body.detail).toMatch(
        /Confidence score is required|Reproducibility is required/,
      );

      const completed = await save(
        draftUrl,
        completeReview({
          version: resaved.body.version,
          scores: { originality: 4, clarity: 4, significance: 4, reproducibility: 2 },
        }),
      );
      expect((await submit(draftUrl, completed.body.version)).status).toBe(200);
    });

    it('refuses a change based on an old version', async () => {
      const res = await change({ version: 1, definition: STANDARD_REVIEW_FORM });

      expect(res.status).toBe(409);
    });

    it('does not add a version when nothing changed', async () => {
      const res = await change({ version: 2, definition: stricter });

      expect(res.status).toBe(200);
      expect(res.body.version).toBe(2);
    });

    it('refuses a form that makes no sense', async () => {
      const twice = await change({
        version: 2,
        definition: {
          ...STANDARD_REVIEW_FORM,
          criteria: [STANDARD_REVIEW_FORM.criteria[0], STANDARD_REVIEW_FORM.criteria[0]],
        },
      });
      const upsideDown = await change({
        version: 2,
        definition: {
          ...STANDARD_REVIEW_FORM,
          criteria: [{ key: 'depth', label: 'Depth', min: 5, max: 1, required: true }],
        },
      });

      expect(twice.status).toBe(400);
      expect(upsideDown.status).toBe(400);
    });

    it('is for organisers only, and works under the restricted database role', async () => {
      expect(
        (await change({ version: 2, definition: STANDARD_REVIEW_FORM }, reviewer.cookie)).status,
      ).toBe(403);

      const res = await asApiRole(() => change({ version: 2, definition: STANDARD_REVIEW_FORM }));
      expect(res.status).toBe(200);
      expect(res.body.version).toBe(3);
    });
  });

  it('keeps only the minimum number of reviews from the old review configuration', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/conferences/${conference.id}/settings`)
      .set('Cookie', organizer.cookie)
      .send({ reviewConfig: { minimumReviews: 2 } });
    expect(res.status).toBe(200);

    const row = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
    // The list of score names the old schema added by default is not stored
    // any more; it used to break every later review (settings audit P3).
    expect(row.reviewConfig).toEqual({ minimumReviews: 2 });
  });
});
