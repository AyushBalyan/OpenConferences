import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  legacyFeeSchedule,
  setModules,
  uniqueSuffix,
  type TestConference,
} from '../kit/index.ts';

/** The switches for more than one track and for the student rate. */
describe('Tracks and student rate modules', () => {
  let app: INestApplication;
  let conference: TestConference;
  let cookie = '';

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;
  const addTrack = () =>
    api()
      .post(`${base()}/tracks`)
      .set('Cookie', cookie)
      .send({ slug: `track-${uniqueSuffix()}`, name: 'Another Track' });
  const studentQueue = () => api().get(`${base()}/student-verifications`).set('Cookie', cookie);

  beforeAll(async () => {
    app = await bootTestApp();
    const organizationId = (await createOrganization()).id;
    // A new conference: one track, both modules off.
    conference = await createConference({
      organizationId,
      overrides: { feeSchedule: legacyFeeSchedule() },
    });
    const organizer = await createUserWithSession(
      app,
      `tracks-organizer-${uniqueSuffix()}@example.com`,
      'Tracks Organizer',
      { twoFactorEnabled: true },
    );
    cookie = organizer.cookie;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('multiple tracks', () => {
    it('refuses a second track while the module is off', async () => {
      const res = await addTrack();

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('MODULE_OFF');
    });

    it('still lists the one track every conference has', async () => {
      const res = await api().get(`${base()}/tracks`).set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.data ?? res.body).toHaveLength(1);
    });

    it('allows more tracks once the module is on', async () => {
      await setModules(conference.id, { multipleTracks: true });

      expect((await addTrack()).status).toBe(201);
    });
  });

  describe('student rate', () => {
    it('refuses the student proof queue while the module is off', async () => {
      await setModules(conference.id, { registration: true });

      const res = await studentQueue();

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('MODULE_OFF');
    });

    it('answers once the module is on', async () => {
      await setModules(conference.id, { studentRate: true });

      expect((await studentQueue()).status).toBe(200);
    });
  });
});
