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
  legacyFeeSchedule,
  setModules,
  uniqueSuffix,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/**
 * Author response, revisions and final versions each have a switch. With the
 * switch off, the part of the paper flow that belongs to it is refused, and
 * the rest of the flow carries on: a paper can still be accepted or rejected.
 */
describe('Paper flow modules', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let organizer = { userId: '', cookie: '' };
  let author = { userId: '', cookie: '' };

  /** A paper by the author, in the given state. */
  async function paper(status: 'SUBMITTED' | 'DECISION_MADE'): Promise<string> {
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
          abstract: 'Abstract',
          keywords: ['modules'],
          status,
          submittedAt: new Date(),
        },
      });
      await tx.authorship.create({
        data: {
          id: generateId(),
          paperId,
          userId: author.userId,
          fullName: 'Flow Author',
          email: `flow-author-${uniqueSuffix()}@example.com`,
          order: 1,
          isCorresponding: true,
        },
      });
    });
    return paperId;
  }

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;

  const decide = (paperId: string, outcome: string) =>
    api()
      .post(`${base()}/papers/${paperId}/decision`)
      .set('Cookie', organizer.cookie)
      .send({ outcome, version: 0 });

  const upload = (paperId: string, kind: 'REVISION' | 'CAMERA_READY') =>
    api().post(`${base()}/papers/${paperId}/versions/initiate`).set('Cookie', author.cookie).send({
      kind,
      originalFilename: 'paper.pdf',
      contentType: 'application/pdf',
      sizeBytes: 1024,
    });

  const expectOff = (res: { status: number; body: { code?: string; detail?: string } }) => {
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('MODULE_OFF');
    expect(res.body.detail).toMatch(/switched off for this conference/);
  };

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    conference = await createConference({
      organizationId,
      overrides: {
        status: 'CFP_CLOSED',
        cfpOpensAt: new Date(Date.now() - 30 * DAY_MS),
        cfpClosesAt: new Date(Date.now() - DAY_MS),
        cameraReadyDueAt: new Date(Date.now() + 30 * DAY_MS),
      },
    });
    const person = (label: string, twoFactorEnabled: boolean) =>
      createUserWithSession(app, `flow-${label}-${uniqueSuffix()}@example.com`, `Flow ${label}`, {
        twoFactorEnabled,
      });
    organizer = await person('organizer', true);
    author = await person('author', false);
    const conferenceId = conference.id;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId,
      roles: ['ORGANIZER'],
    });
    await grantRoles({ userId: author.userId, organizationId, conferenceId, roles: ['AUTHOR'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('with all three off', () => {
    beforeAll(async () => {
      await setModules(conference.id, {
        authorResponse: false,
        revisions: false,
        finalVersions: false,
      });
    });

    it('refuses reading and writing an author response', async () => {
      const paperId = await paper('SUBMITTED');
      const url = `${base()}/papers/${paperId}/rebuttal`;

      expectOff(await api().get(url).set('Cookie', author.cookie));
      expectOff(await api().post(url).set('Cookie', author.cookie).send({ body: 'We disagree.' }));
    });

    it.each(['MINOR_REVISION', 'MAJOR_REVISION'])(
      'refuses a %s decision, one at a time or in bulk',
      async (outcome) => {
        const paperId = await paper('SUBMITTED');

        expectOff(await decide(paperId, outcome));
        expectOff(
          await api()
            .post(`${base()}/rounds/${generateId()}/decisions/bulk`)
            .set('Cookie', organizer.cookie)
            .send({ items: [{ paperId, outcome, version: 0 }] }),
        );
      },
    );

    it('still lets an organiser reject a paper', async () => {
      const res = await decide(await paper('SUBMITTED'), 'REJECT');

      expect(res.status).toBe(201);
    });

    it('still lets an organiser accept a paper, and opens no registration', async () => {
      const paperId = await paper('SUBMITTED');

      const res = await decide(paperId, 'ACCEPT');

      expect(res.status).toBe(201);
      expect(await prisma.registration.count({ where: { paperId } })).toBe(0);
    });

    it('refuses the upload of a revised file and of a final version', async () => {
      const paperId = await paper('DECISION_MADE');

      expectOff(await upload(paperId, 'REVISION'));
      expectOff(await upload(paperId, 'CAMERA_READY'));
    });
  });

  describe('accepting a paper and registration', () => {
    it('opens a registration when the module is on and set up', async () => {
      const paperId = await paper('SUBMITTED');
      await prisma.conference.update({
        where: { id: conference.id },
        data: { feeSchedule: legacyFeeSchedule() },
      });
      await setModules(conference.id, { registration: true });

      const res = await decide(paperId, 'ACCEPT');

      expect(res.status).toBe(201);
      expect(await prisma.registration.count({ where: { paperId } })).toBe(1);
    });

    it('records the decision without a registration when fees were never set up', async () => {
      // Possible only for a conference that had registration on before the
      // check at switch-on existed. The decision must still go through.
      const paperId = await paper('SUBMITTED');
      await prisma.conference.update({
        where: { id: conference.id },
        data: { feeSchedule: { currency: 'USD' }, registrationDueAt: null },
      });

      const res = await decide(paperId, 'ACCEPT');

      expect(res.status).toBe(201);
      expect(await prisma.registration.count({ where: { paperId } })).toBe(0);
      await setModules(conference.id, { registration: false });
    });
  });

  describe('once they are on', () => {
    beforeAll(async () => {
      await setModules(conference.id, {
        authorResponse: true,
        revisions: true,
        finalVersions: true,
      });
    });

    it('answers every one of those requests on its merits', async () => {
      const submitted = await paper('SUBMITTED');
      const decided = await paper('DECISION_MADE');
      const responses = [
        await api().get(`${base()}/papers/${submitted}/rebuttal`).set('Cookie', author.cookie),
        await decide(submitted, 'MINOR_REVISION'),
        await upload(decided, 'REVISION'),
        await upload(decided, 'CAMERA_READY'),
      ];

      for (const res of responses) {
        expect(res.body.code).not.toBe('MODULE_OFF');
        expect(res.status).toBeLessThan(500);
      }
    });
  });
});
