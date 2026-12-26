import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { getConfig } from '@openconferences/config/env';
import { prisma } from '@openconferences/db';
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

const base = getConfig().api.basePath;
const web = new URL(getConfig().webUrl).origin;

/** Decision D20: how a reviewer invitation is accepted, and how long its links last. */
describe('Accepting reviewer invitations', () => {
  let app: INestApplication;
  let organiserA: SessionUser;
  let organiserB: SessionUser;
  let first: TestConference;
  let second: TestConference;
  let elsewhere: TestConference;

  /** Issues an invitation without email and returns its id and the token in its link. */
  async function invite(organiser: SessionUser, conference: TestConference, email: string) {
    const res = await request(app.getHttpServer())
      .post(`${base}/conferences/${conference.id}/reviewer-invitations`)
      .set('Cookie', organiser.cookie)
      .send({ email, delivery: 'LINK_ONLY' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const token = new URL(res.body.invitationUrl).searchParams.get('reviewerInvite')!;
    return { id: res.body.id as string, token };
  }

  const newUser = (email: string) => createUserWithSession(app, email, 'Invited Reviewer');
  const address = (label: string) => `invite-${label}-${uniqueSuffix()}@example.com`;
  const post = (cookie: string, path: string, body?: unknown) =>
    request(app.getHttpServer()).post(`${base}${path}`).set('Cookie', cookie).send(body);
  const pending = (cookie: string) =>
    request(app.getHttpServer()).get(`${base}/me/reviewer-invitations`).set('Cookie', cookie);
  const isReviewer = async (userId: string, conferenceId: string) =>
    (await prisma.roleGrant.count({
      where: { role: 'REVIEWER', membership: { userId, conferenceId } },
    })) > 0;

  beforeAll(async () => {
    app = await bootTestApp();
    const societyA = await createOrganization({ name: 'Society A' });
    const societyB = await createOrganization({ name: 'Society B' });
    first = await createConference({ organizationId: societyA.id, overrides: { name: 'First' } });
    second = await createConference({ organizationId: societyA.id, overrides: { name: 'Second' } });
    elsewhere = await createConference({
      organizationId: societyB.id,
      overrides: { name: 'Elsewhere' },
    });
    const organiser = async (organizationId: string, conferences: TestConference[]) => {
      const user = await createUserWithSession(app, address('organiser'), 'Organiser', {
        twoFactorEnabled: true,
      });
      for (const conference of conferences)
        await grantRoles({
          userId: user.userId,
          organizationId,
          conferenceId: conference.id,
          roles: ['ORGANIZER'],
        });
      return user;
    };
    organiserA = await organiser(societyA.id, [first, second]);
    organiserB = await organiser(societyB.id, [elsewhere]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("accepts the link and the same organisation's other invitations, and no other organisation's", async () => {
    const email = address('three');
    const fromFirst = await invite(organiserA, first, email);
    const fromSecond = await invite(organiserA, second, email);
    const fromElsewhere = await invite(organiserB, elsewhere, email);
    const reviewer = await newUser(email);

    const res = await post(reviewer.cookie, '/reviewer-invitations/accept-from-link', {
      token: fromFirst.token,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.invitation.id).toBe(fromFirst.id);
    expect(res.body.conferenceName).toBe('First');
    expect(res.body.organizationName).toBe('Society A');
    expect(res.body.alsoAccepted).toEqual([
      { id: fromSecond.id, conferenceId: second.id, conferenceName: 'Second' },
    ]);

    expect(await isReviewer(reviewer.userId, first.id)).toBe(true);
    expect(await isReviewer(reviewer.userId, second.id)).toBe(true);
    expect(await isReviewer(reviewer.userId, elsewhere.id)).toBe(false);

    // The other organisation's invitation waits on Home for an answer.
    const waiting = await pending(reviewer.cookie);
    expect(waiting.status).toBe(200);
    expect(waiting.body.data).toHaveLength(1);
    expect(waiting.body.data[0]).toMatchObject({
      id: fromElsewhere.id,
      conferenceId: elsewhere.id,
      conferenceName: 'Elsewhere',
      organizationName: 'Society B',
    });
  });

  it("lets a person accept or decline their own waiting invitations, and nobody else's", async () => {
    const email = address('own');
    const toAccept = await invite(organiserA, first, email);
    const toDecline = await invite(organiserB, elsewhere, email);
    const reviewer = await newUser(email);
    const stranger = await newUser(address('stranger'));

    const notMine = await post(stranger.cookie, `/me/reviewer-invitations/${toAccept.id}/accept`);
    expect(notMine.status).toBe(404);
    expect(notMine.body.code).toBe('INVITATION_NOT_FOUND');
    expect((await pending(stranger.cookie)).body.data).toEqual([]);

    const accepted = await post(reviewer.cookie, `/me/reviewer-invitations/${toAccept.id}/accept`);
    expect(accepted.status).toBe(200);
    expect(await isReviewer(reviewer.userId, first.id)).toBe(true);

    const declined = await post(
      reviewer.cookie,
      `/me/reviewer-invitations/${toDecline.id}/decline`,
    );
    expect(declined.status).toBe(200);
    expect(declined.body.invitation.status).toBe('DECLINED');
    expect(await isReviewer(reviewer.userId, elsewhere.id)).toBe(false);
    expect((await pending(reviewer.cookie)).body.data).toEqual([]);
  });

  it('says why an invitation cannot be used', async () => {
    const email = address('reasons');
    const reviewer = await newUser(email);
    const accept = (cookie: string, token: string) =>
      post(cookie, '/reviewer-invitations/accept-from-link', { token });

    const expired = await invite(organiserA, first, email);
    await prisma.reviewerInvitation.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const late = await accept(reviewer.cookie, expired.token);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('INVITATION_EXPIRED');

    const removed = await invite(organiserA, second, email);
    await request(app.getHttpServer())
      .delete(`${base}/conferences/${second.id}/reviewer-invitations/${removed.id}`)
      .set('Cookie', organiserA.cookie);
    const gone = await accept(reviewer.cookie, removed.token);
    expect(gone.status).toBe(409);
    expect(gone.body.code).toBe('INVITATION_REVOKED');

    const forSomeoneElse = await invite(organiserB, elsewhere, address('someone-else'));
    const wrongPerson = await accept(reviewer.cookie, forSomeoneElse.token);
    expect(wrongPerson.status).toBe(403);
    expect(wrongPerson.body.code).toBe('INVITATION_OTHER_ADDRESS');

    const unknown = await accept(reviewer.cookie, 'x'.repeat(48));
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('INVITATION_NOT_FOUND');
  });

  describe('the sign-in link in an invitation email', () => {
    const verify = (invitationToken: string, errorCallbackURL: string) => {
      const callback = new URL('/invitation', web);
      callback.searchParams.set('invitationToken', invitationToken);
      return request(app.getHttpServer())
        .get(`${base}/auth/magic-link/verify`)
        .query({
          token: 'not-a-real-sign-in-token',
          callbackURL: callback.toString(),
          errorCallbackURL,
        })
        .redirects(0);
    };

    it('stops working when its invitation has expired, and says so on the invitation page', async () => {
      const expired = await invite(organiserA, first, address('link-expired'));
      await prisma.reviewerInvitation.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      const res = await verify(expired.token, `${web}/invitation`);
      expect(res.status).toBe(302);
      const to = new URL(res.headers.location);
      expect(to.origin).toBe(web);
      expect(to.pathname).toBe('/invitation');
      expect(to.searchParams.get('error')).toBe('INVITATION_EXPIRED');
    });

    it('never redirects to another website', async () => {
      const expired = await invite(organiserA, first, address('link-elsewhere'));
      await prisma.reviewerInvitation.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const res = await verify(expired.token, 'https://elsewhere.example/caught');
      expect(res.status).toBe(410);
      expect(res.body.code).toBe('INVITATION_EXPIRED');
    });

    it('is left to the sign-in service while the invitation is still good', async () => {
      const good = await invite(organiserA, first, address('link-good'));
      const res = await verify(good.token, `${web}/invitation`);
      // The sign-in token here is made up, so the sign-in service refuses it;
      // what matters is that the refusal is not about the invitation.
      expect(res.status).not.toBe(410);
      const location = res.headers.location ?? '';
      expect(location).not.toContain('INVITATION_');
    });
  });

  it('greets an invited person by name when they have one, and plainly when they do not', async () => {
    await ensureNotificationTemplates();
    const emailed = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post(`${base}/conferences/${first.id}/reviewer-invitations`)
        .set('Cookie', organiserA.cookie)
        .send({ email, delivery: 'EMAIL' });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const sent = lastTestNotifications.filter(
        (mail) => mail.templateKey === 'reviewer.invitation' && mail.to === email,
      );
      expect(sent).toHaveLength(1);
      return sent[0]!.html;
    };

    const known = address('named');
    await createUserWithSession(app, known, 'Professor Mira Castell');
    const toKnown = await emailed(known);
    expect(toKnown).toContain('Dear Mira Castell,');

    const toStranger = await emailed(address('stranger'));
    expect(toStranger).toContain('Hello,');
    expect(toStranger).not.toContain('Dear');

    for (const html of [toKnown, toStranger]) {
      expect(html).not.toContain('Dear Professor,');
      expect(html).not.toContain('{{');
      expect(html).toContain('A password is optional.');
      expect(html).not.toContain('may appear empty');
    }
  });

  it('keeps the name and research fields the inviter gives, and greets by that name', async () => {
    await ensureNotificationTemplates();
    const email = address('described');
    const res = await request(app.getHttpServer())
      .post(`${base}/conferences/${first.id}/reviewer-invitations`)
      .set('Cookie', organiserA.cookie)
      .send({
        email,
        delivery: 'EMAIL',
        name: 'Dr Lena Fischer',
        affiliation: 'Harbour Institute',
        researchFields: ['tide gauges', ' sediment '],
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Dr Lena Fischer',
      affiliation: 'Harbour Institute',
      researchFields: ['tide gauges', 'sediment'],
    });
    const sent = lastTestNotifications.filter(
      (mail) => mail.templateKey === 'reviewer.invitation' && mail.to === email,
    );
    expect(sent[0]!.html).toContain('Dear Lena Fischer,');
  });

  it('gives an invitation the lifetime its conference has chosen', async () => {
    await prisma.conference.update({
      where: { id: second.id },
      data: { invitationLifetimeDays: 21 },
    });
    const { id } = await invite(organiserA, second, address('lifetime'));
    const row = await prisma.reviewerInvitation.findUniqueOrThrow({ where: { id } });
    const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(20.9);
    expect(days).toBeLessThan(21.1);
  });
});
