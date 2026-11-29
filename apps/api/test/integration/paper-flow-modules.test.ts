import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, withTenantContext } from '@openconferences/db';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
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

    // Accepting still tries to open a paid registration, which fails where no
    // fees are set (customisation audit C-253). Step 6a separates the two.
    it.todo('still lets an organiser accept a paper');

    it('refuses the upload of a revised file and of a final version', async () => {
      const paperId = await paper('DECISION_MADE');

      expectOff(await upload(paperId, 'REVISION'));
      expectOff(await upload(paperId, 'CAMERA_READY'));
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
