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

const base = getConfig().api.basePath;
const origin = getConfig().api.corsOrigins[0] ?? 'http://localhost:3000';

/** What a person may change about their own account, and who must keep sign-in codes on. */
describe('Your own account', () => {
  let app: INestApplication;
  let person: SessionUser;
  let organizationId = '';
  let conference: TestConference;

  const me = (cookie: string) =>
    request(app.getHttpServer()).get(`${base}/auth/me`).set('Cookie', cookie);
  const change = (cookie: string, body: unknown) =>
    request(app.getHttpServer()).patch(`${base}/auth/me`).set('Cookie', cookie).send(body);
  const newUser = (label: string, twoFactorEnabled = false) =>
    createUserWithSession(
      app,
      `account-${label}-${uniqueSuffix()}@example.com`,
      `Account ${label}`,
      {
        twoFactorEnabled,
      },
    );

  beforeAll(async () => {
    app = await bootTestApp();
    person = await newUser('person');
    organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('starts with no affiliation and no research fields', async () => {
    const res = await me(person.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      affiliation: null,
      researchFields: [],
      signInCodesRequired: false,
      hasPassword: true,
    });
  });

  it('changes name, affiliation and research fields, and tidies the fields', async () => {
    const res = await change(person.cookie, {
      name: '  Nora Varga ',
      affiliation: ' Delta University ',
      researchFields: ['time series', '  Time   Series ', 'hydrology', ''].filter(Boolean),
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Nora Varga',
      affiliation: 'Delta University',
      researchFields: ['time series', 'hydrology'],
    });
    // It is stored, not only echoed back.
    expect((await me(person.cookie)).body).toMatchObject({
      name: 'Nora Varga',
      affiliation: 'Delta University',
      researchFields: ['time series', 'hydrology'],
    });
  });

  it('changes only what is sent, and clears an affiliation sent as empty', async () => {
    const res = await change(person.cookie, { affiliation: '' });
    expect(res.status).toBe(200);
    expect(res.body.affiliation).toBeNull();
    expect(res.body.name).toBe('Nora Varga');
    expect(res.body.researchFields).toEqual(['time series', 'hydrology']);
  });

  it('refuses nothing, an empty name, and too many fields', async () => {
    expect((await change(person.cookie, {})).status).toBe(400);
    expect((await change(person.cookie, { name: '   ' })).status).toBe(400);
    const tooMany = Array.from({ length: 31 }, (_, index) => `field ${index}`);
    expect((await change(person.cookie, { researchFields: tooMany })).status).toBe(400);
  });

  it('needs a sign-in, and never changes another person', async () => {
    expect((await request(app.getHttpServer()).get(`${base}/auth/me`)).status).toBe(401);
    expect(
      (await request(app.getHttpServer()).patch(`${base}/auth/me`).send({ name: 'X' })).status,
    ).toBe(401);
    const other = await newUser('other');
    await change(other.cookie, { affiliation: 'Estuary Lab' });
    expect((await me(person.cookie)).body.affiliation).toBeNull();
  });

  it('sets a first password only on an account that has none', async () => {
    const setPassword = (cookie: string, password: string) =>
      request(app.getHttpServer())
        .post(`${base}/auth/account/password`)
        .set('Cookie', cookie)
        .set('Origin', origin)
        .send({ password });

    expect((await setPassword(person.cookie, 'AnotherPassword123!')).status).toBe(409);

    // Someone who joined from an invitation has an account with no password.
    const invited = await newUser('invited');
    await prisma.account.deleteMany({
      where: { userId: invited.userId, providerId: 'credential' },
    });
    expect((await me(invited.cookie)).body.hasPassword).toBe(false);

    expect((await setPassword(invited.cookie, 'short')).status).toBe(400);
    expect((await setPassword(invited.cookie, 'FirstPassword123!')).status).toBe(200);
    expect((await me(invited.cookie)).body.hasPassword).toBe(true);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: invited.userId } });
    const signIn = await request(app.getHttpServer())
      .post(`${base}/auth/sign-in/email`)
      .set('Origin', origin)
      .send({ email: user.email, password: 'FirstPassword123!' });
    expect(signIn.status).toBe(200);
  });

  describe('sign-in codes', () => {
    let organiser: SessionUser;
    let chair: SessionUser;
    let author: SessionUser;

    beforeAll(async () => {
      organiser = await newUser('organiser');
      chair = await newUser('chair', true);
      author = await newUser('author');
      const grant = (user: SessionUser, role: 'ORGANIZER' | 'CHAIR' | 'AUTHOR') =>
        grantRoles({
          userId: user.userId,
          organizationId,
          conferenceId: conference.id,
          roles: [role],
        });
      await grant(organiser, 'ORGANIZER');
      await grant(chair, 'CHAIR');
      await grant(author, 'AUTHOR');
    });

    const conferenceAs = (cookie: string) =>
      request(app.getHttpServer())
        .get(`${base}/conferences/${conference.id}`)
        .set('Cookie', cookie);
    const switchOff = (cookie: string) =>
      request(app.getHttpServer())
        .post(`${base}/auth/two-factor/disable`)
        .set('Cookie', cookie)
        .set('Origin', origin)
        .send({ password: 'TestPassword123!' });

    it('says who must keep them on', async () => {
      expect((await me(organiser.cookie)).body.signInCodesRequired).toBe(true);
      expect((await me(chair.cookie)).body.signInCodesRequired).toBe(true);
      expect((await me(author.cookie)).body.signInCodesRequired).toBe(false);
    });

    it('are required of an organiser on every route in their conference', async () => {
      // Reading the conference only asks for membership, yet an organiser reads it with an organiser's powers.
      const refused = await conferenceAs(organiser.cookie);
      expect(refused.status).toBe(403);
      expect(refused.body.detail).toMatch(/Multi-factor authentication is required/);

      await prisma.user.update({
        where: { id: organiser.userId },
        data: { twoFactorEnabled: true },
      });
      expect((await conferenceAs(organiser.cookie)).status).toBe(200);
      expect((await conferenceAs(chair.cookie)).status).toBe(200);
    });

    it('are not required of an author', async () => {
      expect((await conferenceAs(author.cookie)).status).toBe(200);
    });

    it('cannot be switched off by a chair or an organiser', async () => {
      for (const user of [chair, organiser]) {
        const res = await switchOff(user.cookie);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('SIGN_IN_CODES_REQUIRED');
      }
      const still = await prisma.user.findUniqueOrThrow({ where: { id: chair.userId } });
      expect(still.twoFactorEnabled).toBe(true);
    });

    it('can be switched off by someone with no such role', async () => {
      const res = await switchOff(author.cookie);
      expect(res.body.code).not.toBe('SIGN_IN_CODES_REQUIRED');
    });
  });
});
