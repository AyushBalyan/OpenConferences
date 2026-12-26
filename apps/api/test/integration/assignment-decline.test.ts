import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma, withTenantContext } from '@openconferences/db';
import {
  bootTestApp,
  completeReview,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
  type SessionUser,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/**
 * Decision D21: a reviewer can say they cannot review an assigned paper, with
 * a reason. The reviewer also sees what the paper is about, without its authors.
 */
describe('A reviewer declines an assigned paper', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let organiser: SessionUser;
  let reviewer: SessionUser;
  let other: SessionUser;
  let author: SessionUser;

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;

  /** A submitted paper assigned to the reviewer; returns the paper and the assignment. */
  async function assigned(to: SessionUser = reviewer) {
    const paperId = generateId();
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: author.userId,
          title: `Paper ${uniqueSuffix()}`,
          abstract: 'An abstract about tide gauges.',
          keywords: ['tide gauges'],
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      });
      await tx.authorship.create({
        data: {
          id: generateId(),
          paperId,
          userId: author.userId,
          fullName: 'Decline Author',
          email: `decline-author-${uniqueSuffix()}@example.com`,
          order: 1,
          isCorresponding: true,
        },
      });
    });
    const res = await api()
      .post(`${base()}/papers/${paperId}/assignments`)
      .set('Cookie', organiser.cookie)
      .send({ reviewerUserId: to.userId });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return { paperId, assignmentId: (res.body.assignment?.id ?? res.body.id) as string };
  }

  const decline = (assignmentId: string, cookie: string, reason = 'Outside my field.') =>
    api()
      .post(`${base()}/assignments/${assignmentId}/decline`)
      .set('Cookie', cookie)
      .send({ reason });
  const mine = (cookie: string) =>
    api().get(`${base()}/review/my-assignments`).set('Cookie', cookie);

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    conference = await createConference({
      organizationId,
      overrides: {
        status: 'REVIEWING',
        cfpOpensAt: new Date(Date.now() - 30 * DAY_MS),
        cfpClosesAt: new Date(Date.now() - DAY_MS),
        reviewDueAt: new Date(Date.now() + 14 * DAY_MS),
      },
    });
    const person = (label: string, twoFactorEnabled = false) =>
      createUserWithSession(app, `decline-${label}-${uniqueSuffix()}@example.com`, label, {
        twoFactorEnabled,
      });
    organiser = await person('organiser', true);
    reviewer = await person('reviewer');
    other = await person('other');
    author = await person('author');
    const grant = (user: SessionUser, role: 'ORGANIZER' | 'REVIEWER' | 'AUTHOR') =>
      grantRoles({
        userId: user.userId,
        organizationId,
        conferenceId: conference.id,
        roles: [role],
      });
    await grant(organiser, 'ORGANIZER');
    await grant(reviewer, 'REVIEWER');
    await grant(other, 'REVIEWER');
    await grant(author, 'AUTHOR');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('shows the reviewer what the paper is about, and never its authors', async () => {
    const { assignmentId } = await assigned();
    const list = await mine(reviewer.cookie);
    expect(list.status).toBe(200);
    const item = list.body.data.find((row: { id: string }) => row.id === assignmentId);
    expect(item.paperAbstract).toBe('An abstract about tide gauges.');
    expect(item.paperKeywords).toEqual(['tide gauges']);
    expect(JSON.stringify(item)).not.toContain('Decline Author');

    const review = await api()
      .get(`${base()}/assignments/${assignmentId}/review`)
      .set('Cookie', reviewer.cookie);
    expect(review.body.paperAbstract).toBe('An abstract about tide gauges.');
    expect(JSON.stringify(review.body)).not.toContain('Decline Author');
  });

  it('takes the paper off the reviewer and keeps the reason', async () => {
    const { paperId, assignmentId } = await assigned();
    const res = await decline(
      assignmentId,
      reviewer.cookie,
      '  A co-author is a close colleague.  ',
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.assignment.status).toBe('DECLINED');
    expect(res.body.assignment.declineReason).toBe('A co-author is a close colleague.');
    expect(res.body.assignment.declinedAt).toBeTruthy();

    const list = await mine(reviewer.cookie);
    expect(list.body.data.map((row: { id: string }) => row.id)).not.toContain(assignmentId);

    // It no longer counts as a reviewer for the paper, and it is on record.
    expect(
      await prisma.reviewerAssignment.count({
        where: { paperId, status: { notIn: ['DECLINED', 'REPLACED'] } },
      }),
    ).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { action: 'assignment.declined', entityId: assignmentId },
      }),
    ).toBe(1);

    // The review can no longer be written, and declining twice is refused.
    const save = await api()
      .put(`${base()}/assignments/${assignmentId}/review`)
      .set('Cookie', reviewer.cookie)
      .send(completeReview());
    expect(save.status).toBe(403);
    const again = await decline(assignmentId, reviewer.cookie);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ASSIGNMENT_NOT_ACTIVE');
  });

  it('needs a reason, and is only for the reviewer the paper is assigned to', async () => {
    const { assignmentId } = await assigned();
    expect((await decline(assignmentId, reviewer.cookie, '   ')).status).toBe(400);
    expect((await decline(assignmentId, reviewer.cookie, 'x'.repeat(1001))).status).toBe(400);

    const stranger = await decline(assignmentId, other.cookie);
    expect(stranger.status).toBe(404);
    const organisers = await decline(assignmentId, organiser.cookie);
    expect(organisers.status).toBe(403);
    expect(
      (await prisma.reviewerAssignment.findUniqueOrThrow({ where: { id: assignmentId } })).status,
    ).toBe('ASSIGNED');
  });

  it('is refused once the review is submitted, or the paper is decided', async () => {
    const done = await assigned();
    const url = `${base()}/assignments/${done.assignmentId}/review`;
    const saved = await api().put(url).set('Cookie', reviewer.cookie).send(completeReview());
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const submitted = await api()
      .post(`${url}/submit`)
      .set('Cookie', reviewer.cookie)
      .send({ version: saved.body.version });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const late = await decline(done.assignmentId, reviewer.cookie);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('REVIEW_ALREADY_SUBMITTED');

    const decided = await assigned();
    const paper = await prisma.paper.findUniqueOrThrow({ where: { id: decided.paperId } });
    const decision = await api()
      .post(`${base()}/papers/${decided.paperId}/decision`)
      .set('Cookie', organiser.cookie)
      .send({ outcome: 'REJECT', version: paper.version });
    expect(decision.status, JSON.stringify(decision.body)).toBe(201);
    const closed = await decline(decided.assignmentId, reviewer.cookie);
    expect(closed.status).toBe(409);
    expect(closed.body.code).toBe('REVIEW_PHASE_LOCKED');
  });
});
