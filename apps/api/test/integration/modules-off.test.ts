import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma } from '@openconferences/db';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  legacyFeeSchedule,
  uniqueSuffix,
  type TestConference,
} from '../kit/index.ts';

/**
 * "Off" has to mean off. For each module that can be switched, every route
 * that belongs to it is refused with the same code while it is off, for an
 * organiser as much as for anyone else, and answers again once it is on.
 *
 * A step that makes another module switchable adds its routes here.
 */
describe('Modules that are off', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let organizerCookie = '';
  let adminCookie = '';
  let reviewerCookie = '';
  const anyId = generateId();

  type Route = {
    method: 'get' | 'post' | 'put';
    path: (id: string) => string;
    body?: object;
    headers?: Record<string, string>;
    /** Who makes the request. An organiser unless the route is only for reviewers. */
    as?: 'reviewer';
  };

  /** Routes owned by each switchable module. */
  const ROUTES: Record<string, Route[]> = {
    reviewerBidding: [
      { method: 'get', path: (id) => `/conferences/${id}/review/paper-pool` },
      { method: 'get', path: (id) => `/conferences/${id}/bids` },
      {
        method: 'put',
        path: (id) => `/conferences/${id}/papers/${anyId}/bids`,
        body: { value: 'YES' },
        as: 'reviewer',
      },
    ],
    conflictDeclaration: [
      { method: 'get', path: (id) => `/conferences/${id}/conflicts-of-interest` },
      { method: 'get', path: (id) => `/conferences/${id}/conflicts-of-interest/declare-targets` },
      {
        method: 'post',
        path: (id) => `/conferences/${id}/conflicts-of-interest`,
        body: { paperId: anyId, type: 'PERSONAL' },
      },
    ],
    registration: [
      { method: 'get', path: (id) => `/conferences/${id}/registrations` },
      { method: 'get', path: (id) => `/conferences/${id}/papers/${anyId}/registration` },
      {
        method: 'get',
        path: (id) => `/conferences/${id}/papers/${anyId}/registration/invoice`,
      },
      {
        method: 'post',
        path: (id) => `/conferences/${id}/papers/${anyId}/registration/payment`,
        body: {},
        headers: { 'Idempotency-Key': 'modules-off-test-key-0001' },
      },
    ],
    outreach: [
      { method: 'get', path: (id) => `/conferences/${id}/outreach/campaigns` },
      { method: 'get', path: (id) => `/conferences/${id}/outreach/templates` },
      { method: 'get', path: (id) => `/conferences/${id}/outreach/sender` },
      { method: 'get', path: (id) => `/conferences/${id}/outreach/campaigns/${anyId}` },
    ],
  };

  const call = (route: Route, conferenceId = conference.id) => {
    const agent = request(app.getHttpServer());
    const url = `/api/v1${route.path(conferenceId)}`;
    const req = agent[route.method](url).set(
      'Cookie',
      route.as === 'reviewer' ? reviewerCookie : organizerCookie,
    );
    if (route.headers) req.set(route.headers);
    return route.body ? req.send(route.body) : req;
  };

  const configuration = () => `/api/v1/conferences/${conference.id}/configuration`;
  const switchModules = async (modules: Record<string, boolean>) => {
    const current = await request(app.getHttpServer())
      .get(configuration())
      .set('Cookie', organizerCookie);
    return request(app.getHttpServer())
      .patch(configuration())
      .set('Cookie', organizerCookie)
      .send({ version: current.body.version, modules });
  };

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    // Fees are set so that registration can be switched on; the modules stay off.
    conference = await createConference({
      organizationId,
      overrides: { feeSchedule: legacyFeeSchedule() },
    });

    const organizer = await createUserWithSession(
      app,
      `modules-organizer-${uniqueSuffix()}@example.com`,
      'Modules Organizer',
      { twoFactorEnabled: true },
    );
    organizerCookie = organizer.cookie;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });

    const reviewer = await createUserWithSession(
      app,
      `modules-reviewer-${uniqueSuffix()}@example.com`,
      'Modules Reviewer',
    );
    reviewerCookie = reviewer.cookie;
    await grantRoles({
      userId: reviewer.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['REVIEWER'],
    });

    const admin = await createUserWithSession(
      app,
      `modules-admin-${uniqueSuffix()}@example.com`,
      'Modules Admin',
      { twoFactorEnabled: true },
    );
    adminCookie = admin.cookie;
    await grantRoles({ userId: admin.userId, organizationId, roles: ['ORG_ADMIN'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('tells the client which modules are on, so it can build its menus', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/conferences/${conference.id}`)
      .set('Cookie', organizerCookie);

    expect(res.status).toBe(200);
    expect(res.body.modules).toEqual({
      reviewerBidding: false,
      conflictDeclaration: false,
      authorResponse: false,
      revisions: true,
      finalVersions: true,
      registration: false,
      studentRate: false,
      multipleTracks: false,
      outreach: false,
      integrations: false,
      reminderDigests: false,
    });
  });

  it('gives a conference created through the API the same starting modules', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/conferences')
      .set('Cookie', adminCookie)
      .send({ organizationId, slug: `modules-${uniqueSuffix()}`, name: 'Created Through The API' });

    expect(res.status).toBe(201);
    const on = Object.entries(res.body.modules)
      .filter(([, value]) => value)
      .map(([key]) => key);
    expect(on).toEqual(['revisions', 'finalVersions']);
  });

  it('leaves a conference set up before modules existed able to do what it could', async () => {
    const legacy = await createConference({ organizationId, preset: 'legacy' });
    const row = await prisma.conference.findUniqueOrThrow({ where: { id: legacy.id } });

    expect(row.modules).toEqual([
      'authorResponse',
      'revisions',
      'finalVersions',
      'registration',
      'studentRate',
      'multipleTracks',
      'outreach',
      'integrations',
      'reminderDigests',
    ]);
  });

  describe.each(Object.keys(ROUTES))('%s', (moduleKey) => {
    const routes = ROUTES[moduleKey]!;

    it.each(routes.map((route) => [`${route.method.toUpperCase()} ${route.path(':id')}`, route]))(
      'refuses %s while it is off, whoever asks',
      async (_label, route) => {
        const res = await call(route as Route);

        expect(res.status).toBe(403);
        expect(res.body.code).toBe('MODULE_OFF');
        expect(res.body.detail).toMatch(/switched off for this conference/);
      },
    );

    it('answers again once an organiser switches it on, and stops when it is switched off', async () => {
      expect((await switchModules({ [moduleKey]: true })).status).toBe(200);
      for (const route of routes) {
        const res = await call(route);
        expect(res.body.code, `${route.method} ${route.path(':id')}`).not.toBe('MODULE_OFF');
      }

      expect((await switchModules({ [moduleKey]: false })).status).toBe(200);
      expect((await call(routes[0]!)).body.code).toBe('MODULE_OFF');
    });
  });

  describe('switching', () => {
    it('is written to the audit log', async () => {
      const entry = await prisma.auditLog.findFirst({
        where: { conferenceId: conference.id, action: 'conference.configuration_updated' },
        orderBy: { createdAt: 'desc' },
      });
      expect(entry?.diff).toMatchObject({ modules: [{ key: 'outreach', on: false }] });
    });

    it('refuses the student rate without registration, and changes nothing', async () => {
      const res = await switchModules({ studentRate: true });

      expect(res.status).toBe(422);
      expect(res.body.detail).toMatch(/Student rate needs Registration and payment to be on/);

      const row = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
      expect(row.modules).not.toContain('studentRate');
    });

    it('refuses registration until fees and a deadline are set, and says what is missing', async () => {
      await prisma.conference.update({ where: { id: conference.id }, data: { feeSchedule: {} } });
      const res = await switchModules({ registration: true });

      expect(res.status).toBe(422);
      expect(res.body.detail).toMatch(/Set the currency and the fees/);
      expect(res.body.detail).toMatch(/Set the registration deadline/);
      const row = await prisma.conference.findUniqueOrThrow({ where: { id: conference.id } });
      expect(row.modules).not.toContain('registration');
    });

    it('allows the student rate together with registration', async () => {
      await prisma.conference.update({
        where: { id: conference.id },
        data: { feeSchedule: legacyFeeSchedule() },
      });
      const res = await switchModules({ registration: true, studentRate: true });

      expect(res.status).toBe(200);
      expect(res.body.modules.studentRate).toBe(true);
    });

    it('refuses a module that does not exist', async () => {
      expect((await switchModules({ teleportation: true })).status).toBe(400);
    });
  });
});
