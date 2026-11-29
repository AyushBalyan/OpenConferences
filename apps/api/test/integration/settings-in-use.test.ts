import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma, withTenantContext } from '@openconferences/db';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
  type ConferencePreset,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/** Settings that the code now reads instead of a fixed value. */
describe('Settings in use', () => {
  let app: INestApplication;
  let organizationId = '';
  let organizer = { userId: '', cookie: '' };
  let author = { userId: '', cookie: '' };
  let reviewer = { userId: '', cookie: '' };

  /** A conference that is open for submissions, with the three people in it. */
  async function openConference(
    preset: ConferencePreset,
    extra: { settings?: Record<string, unknown>; reviewConfig?: object; reviewDueInDays?: number },
  ): Promise<TestConference> {
    const conference = await createConference({
      organizationId,
      preset,
      overrides: {
        status: 'CFP_OPEN',
        cfpOpensAt: new Date(Date.now() - DAY_MS),
        cfpClosesAt: new Date(Date.now() + 30 * DAY_MS),
        reviewDueAt: new Date(Date.now() + (extra.reviewDueInDays ?? 60) * DAY_MS),
        ...(extra.settings ? { settings: extra.settings as object } : {}),
        ...(extra.reviewConfig ? { reviewConfig: extra.reviewConfig } : {}),
      },
    });
    const conferenceId = conference.id;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId,
      roles: ['ORGANIZER'],
    });
    await grantRoles({ userId: author.userId, organizationId, conferenceId, roles: ['AUTHOR'] });
    await grantRoles({
      userId: reviewer.userId,
      organizationId,
      conferenceId,
      roles: ['REVIEWER'],
    });
    return conference;
  }

  const createPaper = (conference: TestConference, title: string) =>
    request(app.getHttpServer())
      .post(`/api/v1/conferences/${conference.id}/papers`)
      .set('Cookie', author.cookie)
      .send({
        trackId: conference.trackId,
        title,
        abstract: 'An abstract that is long enough to be accepted.',
        keywords: ['settings'],
      });

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    const person = (label: string, twoFactorEnabled: boolean) =>
      createUserWithSession(
        app,
        `inuse-${label}-${uniqueSuffix()}@example.com`,
        `In Use ${label}`,
        {
          twoFactorEnabled,
        },
      );
    organizer = await person('organizer', true);
    author = await person('author', false);
    reviewer = await person('reviewer', false);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('papers per corresponding author', () => {
    it('has no limit in a new conference', async () => {
      const conference = await openConference('default', {});

      for (const title of ['First', 'Second', 'Third']) {
        expect((await createPaper(conference, title)).status).toBe(201);
      }
    });

    it('is still 2 in a conference set up before the setting existed', async () => {
      const conference = await openConference('legacy', {});

      expect((await createPaper(conference, 'First')).status).toBe(201);
      expect((await createPaper(conference, 'Second')).status).toBe(201);

      const third = await createPaper(conference, 'Third');
      expect(third.status).toBe(409);
      expect(third.body.code).toBe('CORRESPONDING_PAPER_LIMIT');
      expect(third.body.detail).toMatch(/at most 2 papers in this conference/);
    });

    it('follows the setting, and words the refusal to match', async () => {
      const conference = await openConference('default', {
        settings: { 'submission.maxPapersPerCorrespondingAuthor': 1 },
      });

      expect((await createPaper(conference, 'First')).status).toBe(201);

      const second = await createPaper(conference, 'Second');
      expect(second.status).toBe(409);
      expect(second.body.detail).toMatch(/at most 1 paper in this conference/);
    });

    it('changes as soon as an organiser changes the setting', async () => {
      const conference = await openConference('legacy', {});
      await createPaper(conference, 'First');
      await createPaper(conference, 'Second');
      expect((await createPaper(conference, 'Third')).status).toBe(409);

      const configuration = `/api/v1/conferences/${conference.id}/configuration`;
      const current = await request(app.getHttpServer())
        .get(configuration)
        .set('Cookie', organizer.cookie);
      const changed = await request(app.getHttpServer())
        .patch(configuration)
        .set('Cookie', organizer.cookie)
        .send({
          version: current.body.version,
          settings: { 'submission.maxPapersPerCorrespondingAuthor': 3 },
        });
      expect(changed.status).toBe(200);

      expect((await createPaper(conference, 'Third')).status).toBe(201);
      expect((await createPaper(conference, 'Fourth')).status).toBe(409);
    });
  });

  describe('largest manuscript an author may upload', () => {
    const MEGABYTE = 1_048_576;

    /** Starts an upload of the given size for a fresh paper. */
    async function startUpload(conference: TestConference, megabytes: number) {
      const paper = await createPaper(conference, `Upload ${megabytes} MB`);
      expect(paper.status).toBe(201);
      return request(app.getHttpServer())
        .post(`/api/v1/conferences/${conference.id}/papers/${paper.body.id}/versions/initiate`)
        .set('Cookie', author.cookie)
        .send({
          originalFilename: 'paper.pdf',
          contentType: 'application/pdf',
          sizeBytes: megabytes * MEGABYTE,
        });
    }

    it('is 50 MB unless the setting is changed', async () => {
      const conference = await openConference('default', {});

      expect((await startUpload(conference, 40)).status).toBe(200);
    });

    it('follows the setting, and says the limit when it refuses', async () => {
      const conference = await openConference('default', {
        settings: { 'submission.manuscriptMaxMegabytes': 5 },
      });

      expect((await startUpload(conference, 4)).status).toBe(200);

      const tooLarge = await startUpload(conference, 6);
      expect(tooLarge.status).toBe(400);
      expect(tooLarge.body.detail).toMatch(/maximum upload size of 5 MB/);
    });
  });

  describe('minimum reviews before a decision', () => {
    const minimumFor = async (conference: TestConference) => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/conferences/${conference.id}/review-progress`)
        .set('Cookie', organizer.cookie);
      expect(res.status).toBe(200);
      return res.body.minimumReviews;
    };

    it('is 1 unless something says otherwise', async () => {
      expect(await minimumFor(await openConference('default', {}))).toBe(1);
    });

    it('follows the setting', async () => {
      const conference = await openConference('default', {
        settings: { 'review.minimumReviews': 3 },
      });
      expect(await minimumFor(conference)).toBe(3);
    });

    it('still honours a value kept in the old review configuration', async () => {
      const conference = await openConference('legacy', { reviewConfig: { minimumReviews: 2 } });
      expect(await minimumFor(conference)).toBe(2);
    });

    it('prefers the setting when both are present', async () => {
      const conference = await openConference('default', {
        settings: { 'review.minimumReviews': 4 },
        reviewConfig: { minimumReviews: 2 },
      });
      expect(await minimumFor(conference)).toBe(4);
    });
  });

  describe('days a reviewer has to review', () => {
    /** Assigns the reviewer to a fresh paper and returns the days until the deadline. */
    async function daysGiven(conference: TestConference): Promise<number> {
      const paperId = generateId();
      await withTenantContext({}, (tx) =>
        tx.paper.create({
          data: {
            id: paperId,
            organizationId,
            conferenceId: conference.id,
            trackId: conference.trackId,
            submittedById: author.userId,
            title: 'Paper to assign',
            abstract: 'Abstract',
            keywords: ['window'],
            status: 'SUBMITTED',
            submittedAt: new Date(),
          },
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/api/v1/conferences/${conference.id}/papers/${paperId}/assignments`)
        .set('Cookie', organizer.cookie)
        .send({ reviewerUserId: reviewer.userId });
      expect(res.status).toBe(201);

      const assignment = await prisma.reviewerAssignment.findFirstOrThrow({
        where: { paperId, reviewerUserId: reviewer.userId },
      });
      return (assignment.dueAt!.getTime() - Date.now()) / DAY_MS;
    }

    it('is 7 unless the setting is changed', async () => {
      expect(await daysGiven(await openConference('default', {}))).toBeCloseTo(7, 1);
    });

    it('follows the setting', async () => {
      const conference = await openConference('default', {
        settings: { 'review.assignmentWindowDays': 3 },
      });
      expect(await daysGiven(conference)).toBeCloseTo(3, 1);
    });

    it('never runs past the review deadline', async () => {
      const conference = await openConference('default', {
        settings: { 'review.assignmentWindowDays': 21 },
        reviewDueInDays: 5,
      });
      expect(await daysGiven(conference)).toBeCloseTo(5, 1);
    });
  });
});
