import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { prisma } from '@openconferences/db';
import {
  bootTestApp,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
} from '../kit/index.ts';

/**
 * The Phase 2 exit test: one conference driven through its whole life using
 * only the API, the way an organiser, authors and reviewers would.
 *
 * It starts as a skeleton. Each Phase 2 step turns the stage it makes possible
 * from "todo" into a real test. Phase 2 is finished when no stage is left as
 * todo and all three conferences below pass:
 *
 * - a default conference, created with nothing changed and every module off;
 * - the same with registration switched on, through to a paid invoice;
 * - a legacy conference, set up like the live ones, behaving as it did before.
 */
describe('Conference lifecycle', () => {
  let app: INestApplication;
  let organizationId = '';
  let adminCookie = '';

  beforeAll(async () => {
    app = await bootTestApp();
    const organization = await createOrganization();
    organizationId = organization.id;

    const admin = await createUserWithSession(
      app,
      `lifecycle-admin-${uniqueSuffix()}@example.com`,
      'Lifecycle Admin',
      { twoFactorEnabled: true },
    );
    adminCookie = admin.cookie;
    await grantRoles({ userId: admin.userId, organizationId, roles: ['ORG_ADMIN'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('a default conference, with nothing changed', () => {
    let conferenceId = '';

    it('is created through the API with a main track and no configuration', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/conferences')
        .set('Cookie', adminCookie)
        .send({
          organizationId,
          slug: `lifecycle-${uniqueSuffix()}`,
          name: 'Lifecycle Default Conference',
        });

      expect(res.status).toBe(201);
      conferenceId = res.body.id;

      const tracks = await prisma.track.findMany({ where: { conferenceId } });
      expect(tracks).toHaveLength(1);
      expect(res.body.cfpOpensAt).toBeNull();
    });

    it('can be read back by the person who created it', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', adminCookie);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(conferenceId);
    });

    it.todo('opens for submissions once only the submission dates are set');
    it.todo('lets an author join from the submit link and submit a paper');
    it.todo('lets the organiser invite a reviewer and assign the paper');
    it.todo('accepts a complete review and refuses an incomplete one');
    it.todo('records accept, reject and revision decisions with no registration opened');
    it.todo('sends no email that belongs to a module that is off');
    it.todo('never answers with a server error along the way');
  });

  describe('the same conference with registration switched on', () => {
    it.todo('refuses to switch registration on until fees and a deadline are set');
    it.todo('opens a registration when a paper is accepted');
    it.todo('takes a payment through the test payment account and issues an invoice');
  });

  describe('a legacy conference, set up like the live ones', () => {
    it.todo('returns the same conference fields as before Phase 2');
    it.todo('accepts a paper and opens a paid registration, as it does today');
    it.todo('keeps both old registration deadline fields readable');
  });
});
