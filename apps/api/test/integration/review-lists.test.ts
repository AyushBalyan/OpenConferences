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
  type SessionUser,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/**
 * The lists of the reviewer assignment workspace (decision D21): filtering
 * and paging by paper, the Declined queue, a paper's history, the export, and
 * research fields beside each reviewer.
 */
describe('The lists of the assignment workspace', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let chair: SessionUser;
  let reviewer: SessionUser;
  let other: SessionUser;
  let author: SessionUser;
  const ids: Record<string, string> = {};
  const assignments: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;
  const list = (query: Record<string, string | number> = {}) =>
    api().get(`${base()}/review-coordination`).query(query).set('Cookie', chair.cookie);
  const titles = (body: { data: Array<{ paperTitle: string }> }) =>
    body.data.map((row) => row.paperTitle);

  async function paper(key: string, title: string, keywords: string[]) {
    const paperId = generateId();
    ids[key] = paperId;
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: author.userId,
          title,
          abstract: 'Abstract',
          keywords,
          status: 'SUBMITTED',
          submittedAt: new Date(),
          authorships: {
            create: {
              id: generateId(),
              userId: author.userId,
              fullName: 'Lists Author',
              email: `lists-author-${uniqueSuffix()}@example.com`,
              order: 1,
              isCorresponding: true,
            },
          },
        },
      });
    });
  }

  async function assign(key: string, to: SessionUser, dueAt?: Date) {
    const res = await api()
      .post(`${base()}/assignments/bulk`)
      .set('Cookie', chair.cookie)
      .send({ items: [{ paperId: ids[key], reviewerUserId: to.userId }] });
    expect(res.body.data[0].outcome, JSON.stringify(res.body)).toBe('ASSIGNED');
    const id = res.body.data[0].assignmentId as string;
    assignments[`${key}:${to.userId}`] = id;
    // A date in the past cannot be asked for, so an overdue review is written directly.
    if (dueAt) await prisma.reviewerAssignment.update({ where: { id }, data: { dueAt } });
    return id;
  }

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
        // Two reviews are needed, so a paper with one still needs a reviewer.
        settings: { 'review.minimumReviews': 2 },
      },
    });
    const person = (label: string, twoFactorEnabled = false) =>
      createUserWithSession(app, `lists-${label}-${uniqueSuffix()}@example.com`, `Lists ${label}`, {
        twoFactorEnabled,
      });
    chair = await person('chair', true);
    reviewer = await person('reviewer');
    other = await person('other');
    author = await person('author');
    const grant = (user: SessionUser, role: 'CHAIR' | 'REVIEWER' | 'AUTHOR') =>
      grantRoles({
        userId: user.userId,
        organizationId,
        conferenceId: conference.id,
        roles: [role],
      });
    await grant(chair, 'CHAIR');
    await grant(reviewer, 'REVIEWER');
    await grant(other, 'REVIEWER');
    await grant(author, 'AUTHOR');
    await prisma.user.update({
      where: { id: reviewer.userId },
      data: { researchFields: ['hydrology'] },
    });

    await paper('covered', 'Alpha: fully covered', ['hydrology']);
    await paper('late', 'Bravo: one review late', ['floods']);
    await paper('declined', 'Charlie: declined by its reviewer', ['sediment']);
    await paper('empty', 'Delta: nobody yet', []);
    await assign('covered', reviewer);
    await assign('covered', other);
    await assign('late', reviewer, new Date(Date.now() - 2 * DAY_MS));
    const declining = await assign('declined', other);
    const declined = await api()
      .post(`${base()}/assignments/${declining}/decline`)
      .set('Cookie', other.cookie)
      .send({ reason: 'No time this month.' });
    expect(declined.status, JSON.stringify(declined.body)).toBe(200);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns everything when nothing is asked for, with keywords and the decline', async () => {
    const res = await list();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(titles(res.body)).toHaveLength(4);
    expect(res.body.total).toBeUndefined();
    const row = res.body.data.find((item: { paperId: string }) => item.paperId === ids.declined);
    expect(row.paperKeywords).toEqual(['sediment']);
    expect(row.declinedCount).toBe(1);
    expect(row.assignments[0]).toMatchObject({
      status: 'DECLINED',
      declineReason: 'No time this month.',
    });
    expect(res.body.summary).toMatchObject({
      needsReviewers: 3,
      overdueReviews: 1,
      overduePapers: 1,
      declinedPapers: 1,
    });
  });

  it('filters by queue, search and page, and still counts the whole conference', async () => {
    const queue = async (name: string) => titles((await list({ queue: name })).body);
    expect(await queue('NEEDS_REVIEWERS')).toEqual([
      'Bravo: one review late',
      'Charlie: declined by its reviewer',
      'Delta: nobody yet',
    ]);
    expect(await queue('OVERDUE')).toEqual(['Bravo: one review late']);
    expect(await queue('DECLINED')).toEqual(['Charlie: declined by its reviewer']);
    expect(await queue('READY_TO_DECIDE')).toEqual([]);
    expect(titles((await list({ q: 'DELTA' })).body)).toEqual(['Delta: nobody yet']);
    expect(titles((await list({ paperId: ids.late! })).body)).toEqual(['Bravo: one review late']);

    const first = await list({ limit: 2 });
    expect(titles(first.body)).toEqual(['Alpha: fully covered', 'Bravo: one review late']);
    expect(first.body).toMatchObject({ total: 4, nextOffset: 2 });
    const second = await list({ limit: 2, offset: 2 });
    expect(titles(second.body)).toEqual(['Charlie: declined by its reviewer', 'Delta: nobody yet']);
    expect(second.body.nextOffset).toBeNull();
    // The counts on the chips do not change with the filter.
    expect(second.body.summary).toEqual(first.body.summary);
    expect((await list({ queue: 'OVERDUE' })).body.summary.needsReviewers).toBe(3);
    expect((await list({ limit: 500 })).status).toBe(400);
  });

  it("keeps a paper's history: who was assigned, released, put back, and who declined", async () => {
    const id = assignments[`covered:${other.userId}`]!;
    const row = await prisma.reviewerAssignment.findUniqueOrThrow({ where: { id } });
    const released = await api()
      .post(`${base()}/assignments/${id}/intervene`)
      .set('Cookie', chair.cookie)
      .send({ action: 'RELEASE', version: row.version, reason: 'Too many papers already.' });
    expect(released.status, JSON.stringify(released.body)).toBe(200);
    await api()
      .post(`${base()}/assignments/bulk`)
      .set('Cookie', chair.cookie)
      .send({ items: [{ paperId: ids.covered, reviewerUserId: other.userId }] });

    const history = await api()
      .get(`${base()}/papers/${ids.covered}/assignment-history`)
      .set('Cookie', chair.cookie);
    expect(history.status, JSON.stringify(history.body)).toBe(200);
    const events = history.body.data.map(
      (item: { action: string; reviewerName: string | null }) =>
        `${item.action} ${item.reviewerName}`,
    );
    // Newest first.
    expect(events.slice(0, 2)).toEqual(['PUT_BACK Lists other', 'RELEASED Lists other']);
    expect(events).toContain('ASSIGNED Lists reviewer');
    expect(history.body.data[1]).toMatchObject({
      detail: 'Too many papers already.',
      actorName: 'Lists chair',
    });

    const declined = await api()
      .get(`${base()}/papers/${ids.declined}/assignment-history`)
      .set('Cookie', chair.cookie);
    expect(declined.body.data[0]).toMatchObject({
      action: 'DECLINED',
      reviewerName: 'Lists other',
      detail: 'No time this month.',
    });
    expect(
      (
        await api()
          .get(`${base()}/papers/${ids.covered}/assignment-history`)
          .set('Cookie', reviewer.cookie)
      ).status,
    ).toBe(403);
  });

  it('exports every assignment as a CSV file a spreadsheet can open safely', async () => {
    await prisma.paper.update({
      where: { id: ids.empty },
      data: { title: '=SUM(1,2), "quoted"' },
    });
    const res = await api().get(`${base()}/review-coordination/export`).set('Cookie', chair.cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.filename).toMatch(/^assignments-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = (res.body.csv as string).trim().split('\n');
    expect(lines[0]).toBe('Paper number,Paper,Track,Cycle,Reviewer,Email,Status,Due,Reason');
    expect(
      lines.some((line) => line.includes('Bravo: one review late') && line.includes('Overdue')),
    ).toBe(true);
    expect(
      lines.some((line) => line.includes('Declined') && line.includes('No time this month.')),
    ).toBe(true);
    // A title that looks like a formula is written as text, and quotes are doubled.
    expect(res.body.csv).toContain(`"'=SUM(1,2), ""quoted"""`);
    expect(res.body.csv).toContain('No reviewer');
  });

  it("shows each reviewer's research fields in the list by reviewer", async () => {
    const res = await api().get(`${base()}/reviewer-overview`).set('Cookie', chair.cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const row = res.body.data.find((item: { userId: string }) => item.userId === reviewer.userId);
    expect(row.researchFields).toEqual(['hydrology']);
    expect(row.overdue).toBe(1);
  });
});
