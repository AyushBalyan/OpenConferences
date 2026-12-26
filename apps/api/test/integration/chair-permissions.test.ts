import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  setModules,
  uniqueSuffix,
  type SessionUser,
  type TestConference,
} from '../kit/index.ts';

/**
 * Decision D22: a chair runs reviews and decisions only. The table is in
 * docs/redesign/INFORMATION_ARCHITECTURE.md, section 1; each row below is one
 * line of it, checked for a chair and for an organiser.
 */
describe('What a chair may do (decision D22)', () => {
  let app: INestApplication;
  let conference: TestConference;
  let chair: SessionUser;
  let organiser: SessionUser;

  const get = (who: SessionUser, path: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/conferences/${conference.id}${path}`)
      .set('Cookie', who.cookie);
  const post = (who: SessionUser, path: string, body: unknown = {}) =>
    request(app.getHttpServer())
      .post(`/api/v1/conferences/${conference.id}${path}`)
      .set('Cookie', who.cookie)
      .send(body as object);

  beforeAll(async () => {
    app = await bootTestApp();
    const organisation = await createOrganization();
    conference = await createConference({ organizationId: organisation.id, preset: 'legacy' });
    await setModules(conference.id, { registration: true, integrations: true });
    const person = (label: string) =>
      createUserWithSession(app, `d22-${label}-${uniqueSuffix()}@example.com`, label, {
        twoFactorEnabled: true,
      });
    chair = await person('chair');
    organiser = await person('organiser');
    await grantRoles({
      userId: chair.userId,
      organizationId: organisation.id,
      conferenceId: conference.id,
      roles: ['CHAIR'],
    });
    await grantRoles({
      userId: organiser.userId,
      organizationId: organisation.id,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('reviews and decisions stay with the chair', () => {
    it.each([
      ['the review workspace', '/review-coordination'],
      ['recorded decisions', '/decisions'],
      ['the list of members', '/members'],
      ['every paper', '/papers'],
    ])('reads %s', async (_what, path) => {
      expect((await get(chair, path)).status).toBe(200);
    });
  });

  describe('what a chair gains', () => {
    it('invites reviewers and lists the invitations', async () => {
      const invited = await post(chair, '/reviewer-invitations', {
        email: `d22-invitee-${uniqueSuffix()}@example.com`,
        delivery: 'LINK_ONLY',
      });
      expect(invited.status, JSON.stringify(invited.body)).toBe(201);
      const listed = await get(chair, '/reviewer-invitations');
      expect(listed.status).toBe(200);
      expect(listed.body.data.map((row: { id: string }) => row.id)).toContain(invited.body.id);
    });

    it('sees who a message would reach', async () => {
      expect((await get(chair, '/messages/recipients?audience=REVIEWERS')).status).toBe(200);
    });

    it('reads the email log', async () => {
      expect((await get(chair, '/notification-logs')).status).toBe(200);
    });

    it('reads review figures, which carry no registrations and no money', async () => {
      const figures = await get(chair, '/analytics/reviews');
      expect(figures.status, JSON.stringify(figures.body)).toBe(200);
      expect(Object.keys(figures.body).sort()).toEqual([
        'authors',
        'computedAt',
        'conferenceId',
        'decisions',
        'institutions',
        'reviews',
        'submissions',
      ]);
    });
  });

  describe('what a chair loses, and an organiser keeps', () => {
    it.each([
      ['all registrations', '/registrations'],
      ['student proof', '/student-verifications'],
      ['revenue figures', '/analytics/overview'],
    ])('%s', async (_what, path) => {
      expect((await get(chair, path)).status).toBe(403);
      expect((await get(organiser, path)).status).toBe(200);
    });

    it('integrations', async () => {
      expect((await get(chair, '/integrations')).status).toBe(403);
      // The bot API has its own test suite; here it is enough that an organiser is not refused.
      expect((await get(organiser, '/integrations')).status).not.toBe(403);
    });

    it('extending the early rate', async () => {
      const body = { registrationIds: [], earlyBirdEndsAt: null };
      expect((await post(chair, '/registrations/early-bird-extension', body)).status).toBe(403);
      expect((await post(organiser, '/registrations/early-bird-extension', body)).status).not.toBe(
        403,
      );
    });
  });

  describe('what stays with the organiser', () => {
    it.each([
      ['email templates', '/notification-templates'],
      ['the audit log', '/audit-logs'],
    ])('a chair cannot read %s', async (_what, path) => {
      expect((await get(chair, path)).status).toBe(403);
      expect((await get(organiser, path)).status).toBe(200);
    });
  });
});
