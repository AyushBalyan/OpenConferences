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

/**
 * Members of a conference (Phase 4, step 5): searching them, adding a person
 * by email whether or not they have an account, and removing one.
 */
describe('Members of a conference', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let organiser: SessionUser;
  let chair: SessionUser;
  let reviewer: SessionUser;
  let newcomer: SessionUser;
  const emails: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;
  const list = (query: Record<string, string> = {}, cookie = organiser.cookie) =>
    api().get(`${base()}/members`).query(query).set('Cookie', cookie);
  const add = (body: Record<string, unknown>, cookie = organiser.cookie) =>
    api().post(`${base()}/members/add`).set('Cookie', cookie).send(body);
  const remove = (userId: string, cookie = organiser.cookie) =>
    api().post(`${base()}/members/remove`).set('Cookie', cookie).send({ userId });
  const rolesOf = async (userId: string) =>
    (
      await prisma.roleGrant.findMany({
        where: { membership: { userId, conferenceId: conference.id } },
        select: { role: true },
      })
    )
      .map((grant) => grant.role)
      .sort();

  beforeAll(async () => {
    app = await bootTestApp();
    await ensureNotificationTemplates();
    organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
    const person = async (label: string, name: string, twoFactorEnabled = false) => {
      emails[label] = `mem-${label}-${uniqueSuffix()}@example.com`;
      return createUserWithSession(app, emails[label]!, name, { twoFactorEnabled });
    };
    organiser = await person('organiser', 'Olga Organiser', true);
    chair = await person('chair', 'Carl Chair', true);
    reviewer = await person('reviewer', 'Rita Reviewer');
    newcomer = await person('newcomer', 'Nils Newcomer');
    const grant = (user: SessionUser, roles: Array<'ORGANIZER' | 'CHAIR' | 'REVIEWER'>) =>
      grantRoles({ userId: user.userId, organizationId, conferenceId: conference.id, roles });
    await grant(organiser, ['ORGANIZER']);
    await grant(chair, ['CHAIR']);
    await grant(reviewer, ['REVIEWER']);
  });

  beforeEach(() => {
    lastTestNotifications.length = 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('finds members by part of a name or an email, across roles', async () => {
    const byName = await list({ q: 'rita' });
    expect(byName.status, JSON.stringify(byName.body)).toBe(200);
    expect(byName.body.data.map((row: { email: string }) => row.email)).toEqual([emails.reviewer]);
    const byEmail = await list({ q: emails.chair!.slice(0, 12).toUpperCase() });
    expect(byEmail.body.data.map((row: { email: string }) => row.email)).toContain(emails.chair);
    expect((await list({ q: 'nobody-by-this-name' })).body.data).toEqual([]);
    // A chair may look, as before.
    expect((await list({ q: 'rita' }, chair.cookie)).status).toBe(200);
  });

  it('gives the roles at once to someone who has an account', async () => {
    const added = await add({
      email: emails.newcomer!.toUpperCase(),
      roles: ['CHAIR', 'REVIEWER'],
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body).toMatchObject({ outcome: 'ADDED', addedRoles: ['CHAIR', 'REVIEWER'] });
    expect(await rolesOf(newcomer.userId)).toEqual(['CHAIR', 'REVIEWER']);
    expect(
      lastTestNotifications.filter((mail) => mail.templateKey.endsWith('.invitation')),
    ).toEqual([]);

    // Adding again changes nothing and is not an error.
    const again = await add({ email: emails.newcomer, roles: ['CHAIR'] });
    expect(again.body).toMatchObject({ outcome: 'ADDED', addedRoles: [] });
  });

  it('invites someone who has no account, and accepting gives the roles', async () => {
    const email = `mem-stranger-${uniqueSuffix()}@example.com`;
    const added = await add({ email, name: 'Dr Sana Stranger', roles: ['CHAIR'] });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body).toMatchObject({ outcome: 'INVITED', email });

    const mail = lastTestNotifications.filter((item) => item.to === email);
    expect(mail.map((item) => item.templateKey)).toEqual(['member.invitation']);
    expect(mail[0]!.html).toContain('Dear Sana Stranger,');
    expect(mail[0]!.html).toContain('as a chair');
    expect(mail[0]!.html).not.toContain('{{');

    const invitation = await prisma.reviewerInvitation.findFirstOrThrow({
      where: { conferenceId: conference.id, email },
    });
    expect(invitation.roles).toEqual(['CHAIR']);

    // They create their account and sign in; their waiting invitation is theirs to accept.
    const stranger = await createUserWithSession(app, email, 'Sana Stranger');
    const accepted = await api()
      .post(`/api/v1/me/reviewer-invitations/${invitation.id}/accept`)
      .set('Cookie', stranger.cookie)
      .send({});
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(await rolesOf(stranger.userId)).toEqual(['CHAIR']);

    // A second invitation while one waits is refused.
    const other = `mem-twice-${uniqueSuffix()}@example.com`;
    expect((await add({ email: other, roles: ['REVIEWER'] })).status).toBe(201);
    expect((await add({ email: other, roles: ['REVIEWER'] })).status).toBe(409);
  });

  it('lets an organiser give only roles below their own, and a chair none', async () => {
    const email = `mem-refused-${uniqueSuffix()}@example.com`;
    expect((await add({ email, roles: ['ORGANIZER'] })).status).toBe(403);
    expect((await add({ email, roles: ['REVIEWER'] }, chair.cookie)).status).toBe(403);
    expect((await add({ email, roles: [] })).status).toBe(400);
  });

  it('removes a person, but not one with unfinished reviews, oneself, or an equal', async () => {
    expect((await remove(organiser.userId)).status).toBe(400);
    expect((await remove(reviewer.userId, chair.cookie)).status).toBe(403);

    // A reviewer with a paper still to review must be released first.
    const paperId = generateId();
    await withTenantContext({}, (tx) =>
      tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: organiser.userId,
          title: 'A paper under review',
          abstract: 'Abstract',
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      }),
    );
    const assigned = await api()
      .post(`${base()}/papers/${paperId}/assignments`)
      .set('Cookie', organiser.cookie)
      .send({ reviewerUserId: reviewer.userId });
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(201);
    const busy = await remove(reviewer.userId);
    expect(busy.status).toBe(409);
    expect(JSON.stringify(busy.body)).toContain('unfinished review');

    await prisma.reviewerAssignment.updateMany({
      where: { reviewerUserId: reviewer.userId, conferenceId: conference.id },
      data: { status: 'REPLACED' },
    });
    const gone = await remove(reviewer.userId);
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    expect(gone.body).toMatchObject({ removedRoles: ['REVIEWER'], staysAsAuthor: false });
    expect(await rolesOf(reviewer.userId)).toEqual([]);
    expect((await remove(reviewer.userId)).status).toBe(404);

    // Someone who is also an author keeps that.
    const membership = await prisma.membership.findFirstOrThrow({
      where: { userId: chair.userId, conferenceId: conference.id },
    });
    await prisma.roleGrant.create({
      data: { id: generateId(), membershipId: membership.id, role: 'AUTHOR' },
    });
    const kept = await remove(chair.userId);
    expect(kept.body).toMatchObject({ removedRoles: ['CHAIR'], staysAsAuthor: true });
    expect(await rolesOf(chair.userId)).toEqual(['AUTHOR']);
  });
});
