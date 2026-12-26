import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
import { ensureNotificationTemplates } from '../helpers/notifications.ts';
import { lastTestNotifications } from '../../src/messaging/notification.service.ts';

const DAY_MS = 86_400_000;

/**
 * The server side of the reviewer assignment workspace (decision D21):
 * assigning many at once, who could review a paper, putting a released
 * reviewer back, and the emails that go with them.
 */
describe('The assignment workspace', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let chair: SessionUser;
  let first: SessionUser;
  let second: SessionUser;
  let author: SessionUser;
  let outsider: SessionUser;
  const emails: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;

  async function paper(title: string, keywords: string[]) {
    const paperId = generateId();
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
        },
      });
      await tx.authorship.create({
        data: {
          id: generateId(),
          paperId,
          userId: author.userId,
          fullName: 'Workspace Author',
          email: emails.author!,
          order: 1,
          isCorresponding: true,
        },
      });
    });
    return paperId;
  }

  const assignMany = (
    items: Array<{ paperId: string; reviewerUserId: string; dueAt?: string }>,
    cookie = chair.cookie,
  ) => api().post(`${base()}/assignments/bulk`).set('Cookie', cookie).send({ items });
  const candidates = (paperId: string, cookie = chair.cookie) =>
    api().get(`${base()}/papers/${paperId}/reviewer-candidates`).set('Cookie', cookie);
  const sentTo = (email: string, templateKey: string) =>
    lastTestNotifications.filter((mail) => mail.to === email && mail.templateKey === templateKey);
  const outcomes = (body: { data: Array<{ outcome: string }> }) =>
    body.data.map((row) => row.outcome);

  beforeAll(async () => {
    app = await bootTestApp();
    await ensureNotificationTemplates();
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
    const person = async (label: string, twoFactorEnabled = false) => {
      emails[label] = `ws-${label}-${uniqueSuffix()}@example.com`;
      return createUserWithSession(app, emails[label]!, `Workspace ${label}`, { twoFactorEnabled });
    };
    chair = await person('chair', true);
    first = await person('first');
    second = await person('second');
    author = await person('author');
    outsider = await person('outsider');
    const grant = (user: SessionUser, roles: Array<'CHAIR' | 'REVIEWER' | 'AUTHOR'>) =>
      grantRoles({ userId: user.userId, organizationId, conferenceId: conference.id, roles });
    await grant(chair, ['CHAIR']);
    await grant(first, ['REVIEWER']);
    await grant(second, ['REVIEWER']);
    // An author who also reviews for the conference, to show the conflict.
    await grant(author, ['AUTHOR', 'REVIEWER']);
    await prisma.user.update({
      where: { id: first.userId },
      data: { researchFields: ['tide gauges', 'ocean modelling'] },
    });
    await prisma.user.update({
      where: { id: second.userId },
      data: { researchFields: ['metadata'] },
    });
  });

  beforeEach(() => {
    lastTestNotifications.length = 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('assigns many at once, answers for each row, and sends each reviewer one email', async () => {
    const one = await paper('Tide gauges at three stations', ['tide gauges']);
    const two = await paper('A vocabulary for sensor metadata', ['metadata']);
    const items = [
      { paperId: one, reviewerUserId: first.userId },
      { paperId: two, reviewerUserId: first.userId },
      { paperId: one, reviewerUserId: second.userId },
      { paperId: one, reviewerUserId: author.userId },
      { paperId: two, reviewerUserId: outsider.userId },
      { paperId: one, reviewerUserId: first.userId },
    ];
    const res = await assignMany(items);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(outcomes(res.body)).toEqual([
      'ASSIGNED',
      'ASSIGNED',
      'ASSIGNED',
      'REFUSED',
      'REFUSED',
      'REFUSED',
    ]);
    expect(res.body.data[3].message).toBe('Reviewer is an author of this paper');
    expect(res.body.data[4].message).toBe('Reviewer not found in this conference');
    expect(res.body.data[5].message).toBe('This reviewer is listed twice for the paper');
    expect(res.body.assigned).toBe(3);
    expect(res.body.reviewersEmailed).toBe(2);

    // Two papers for one reviewer are one email that lists both.
    const batch = sentTo(emails.first!, 'assignment.batch_notified');
    expect(batch).toHaveLength(1);
    expect(batch[0]!.html).toContain('Tide gauges at three stations');
    expect(batch[0]!.html).toContain('A vocabulary for sensor metadata');
    expect(sentTo(emails.first!, 'assignment.notified')).toHaveLength(0);
    // One paper is the usual email.
    expect(sentTo(emails.second!, 'assignment.notified')).toHaveLength(1);
    expect(sentTo(emails.author!, 'assignment.notified')).toHaveLength(0);

    // The papers are now in review.
    expect((await prisma.paper.findUniqueOrThrow({ where: { id: one } })).status).toBe(
      'UNDER_REVIEW',
    );

    // Sending the same request again assigns nothing twice and emails nobody.
    lastTestNotifications.length = 0;
    const again = await assignMany(items.slice(0, 3));
    expect(outcomes(again.body)).toEqual([
      'ALREADY_ASSIGNED',
      'ALREADY_ASSIGNED',
      'ALREADY_ASSIGNED',
    ]);
    expect(again.body.data[0].assignmentId).toBe(res.body.data[0].assignmentId);
    expect(again.body.assigned).toBe(0);
    expect(lastTestNotifications).toHaveLength(0);
    expect(await prisma.reviewerAssignment.count({ where: { paperId: one } })).toBe(2);
  });

  it('lists who could review a paper, with load, matching fields and why someone is blocked', async () => {
    const target = await paper('Storm surge and tide gauges', ['Tide Gauges', 'storm surge']);
    const other = await paper('Another paper', ['buoys']);
    await assignMany([
      { paperId: other, reviewerUserId: second.userId },
      { paperId: target, reviewerUserId: second.userId },
    ]);

    const res = await candidates(target);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.keywords).toEqual(['Tide Gauges', 'storm surge']);
    const byId = new Map<string, Record<string, unknown>>(
      res.body.data.map((row: { userId: string }) => [row.userId, row]),
    );

    // The best match who is free comes first; fields match whatever their case.
    expect(res.body.data[0].userId).toBe(first.userId);
    expect(byId.get(first.userId)).toMatchObject({
      matchedFields: ['tide gauges'],
      blocked: null,
      wasReleased: false,
    });
    expect(byId.get(second.userId)).toMatchObject({
      blocked: { code: 'ON_PAPER', message: 'Already on this paper' },
    });
    expect(Number(byId.get(second.userId)!.outstanding)).toBeGreaterThanOrEqual(2);
    expect(byId.get(author.userId)).toMatchObject({
      blocked: { code: 'AUTHOR', message: 'An author of this paper' },
    });
    // Someone who is not a reviewer of the conference is not offered.
    expect(byId.has(outsider.userId)).toBe(false);
    // Blocked people come after everyone who can be chosen.
    const blockedFrom = res.body.data.findIndex((row: { blocked: unknown }) => row.blocked);
    expect(res.body.data.slice(blockedFrom).every((row: { blocked: unknown }) => row.blocked)).toBe(
      true,
    );
  });

  it('tells a released reviewer, and lets them be put back on the paper', async () => {
    const target = await paper('Release and return', ['metadata']);
    const assigned = await assignMany([{ paperId: target, reviewerUserId: second.userId }]);
    const assignmentId = assigned.body.data[0].assignmentId as string;
    lastTestNotifications.length = 0;

    const released = await api()
      .post(`${base()}/assignments/${assignmentId}/intervene`)
      .set('Cookie', chair.cookie)
      .send({ action: 'RELEASE', version: 0, reason: 'Assigned by mistake.' });
    expect(released.status, JSON.stringify(released.body)).toBe(200);
    const told = sentTo(emails.second!, 'assignment.released');
    expect(told).toHaveLength(1);
    expect(told[0]!.html).toContain('Release and return');

    const offered = await candidates(target);
    expect(
      offered.body.data.find((row: { userId: string }) => row.userId === second.userId),
    ).toMatchObject({ blocked: null, wasReleased: true });

    const back = await assignMany([{ paperId: target, reviewerUserId: second.userId }]);
    expect(back.body.data[0]).toMatchObject({
      outcome: 'ASSIGNED',
      assignmentId,
      message: 'Put back on the paper',
    });
    const row = await prisma.reviewerAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
    expect(row).toMatchObject({ status: 'ASSIGNED', releasedAt: null, releaseReason: null });
    expect(await prisma.reviewerAssignment.count({ where: { paperId: target } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { action: 'reviewer.put_back', entityId: assignmentId },
      }),
    ).toBe(1);
  });

  it('does not give a paper back to a reviewer who declined it', async () => {
    const target = await paper('Declined by its reviewer', ['metadata']);
    const assigned = await assignMany([{ paperId: target, reviewerUserId: second.userId }]);
    const declined = await api()
      .post(`${base()}/assignments/${assigned.body.data[0].assignmentId}/decline`)
      .set('Cookie', second.cookie)
      .send({ reason: 'A co-author is a close colleague.' });
    expect(declined.status, JSON.stringify(declined.body)).toBe(200);

    const offered = await candidates(target);
    expect(
      offered.body.data.find((row: { userId: string }) => row.userId === second.userId).blocked,
    ).toEqual({
      code: 'DECLINED',
      message: 'Declined this paper: A co-author is a close colleague.',
    });
    const again = await assignMany([{ paperId: target, reviewerUserId: second.userId }]);
    expect(again.body.data[0]).toMatchObject({
      outcome: 'REFUSED',
      message: 'This reviewer declined the paper',
    });
  });

  it('is for the people who run reviews, and has a limit', async () => {
    const target = await paper('Not for reviewers', []);
    expect(
      (await assignMany([{ paperId: target, reviewerUserId: first.userId }], first.cookie)).status,
    ).toBe(403);
    expect((await candidates(target, first.cookie)).status).toBe(403);
    expect((await assignMany([])).status).toBe(400);
    const tooMany = Array.from({ length: 201 }, () => ({
      paperId: target,
      reviewerUserId: first.userId,
    }));
    expect((await assignMany(tooMany)).status).toBe(400);
    // A row with a date that has passed, or a paper that is not there, is refused on its own.
    const mixed = await assignMany([
      { paperId: target, reviewerUserId: first.userId, dueAt: new Date(0).toISOString() },
      { paperId: generateId(), reviewerUserId: first.userId },
      { paperId: target, reviewerUserId: second.userId },
    ]);
    expect(outcomes(mixed.body)).toEqual(['REFUSED', 'REFUSED', 'ASSIGNED']);
    expect(mixed.body.data[1].message).toBe('Paper not found');
  });
});
