import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, withTenantContext } from '@openconferences/db';
import {
  bootTestApp,
  createOrganization,
  createUserWithSession,
  uniqueSuffix,
  type SessionUser,
} from '../kit/index.ts';

/** An organisation admin creates conferences in their own organisation, and in no other. */
describe('Creating a conference', () => {
  let app: INestApplication;
  let admin: SessionUser;
  let own = '';
  let other = '';

  const create = (organizationId: string) =>
    request(app.getHttpServer())
      .post('/api/v1/conferences')
      .set('Cookie', admin.cookie)
      .send({ organizationId, name: 'A new conference', slug: `new-${uniqueSuffix()}` });

  beforeAll(async () => {
    app = await bootTestApp();
    own = (await createOrganization()).id;
    other = (await createOrganization()).id;
    admin = await createUserWithSession(
      app,
      `org-admin-${uniqueSuffix()}@example.com`,
      'Org Admin',
      {
        twoFactorEnabled: true,
      },
    );
    await withTenantContext({}, (tx) =>
      tx.membership.create({
        data: {
          id: generateId(),
          userId: admin.userId,
          organizationId: own,
          scope: 'ORGANIZATION',
          roles: { create: { id: generateId(), role: 'ORG_ADMIN' } },
        },
      }),
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('works in the admin’s own organisation, and makes them its organiser', async () => {
    const made = await create(own);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.myRoles).toContain('ORGANIZER');
  });

  it('is refused in an organisation they do not administer', async () => {
    const refused = await create(other);
    expect([403, 404]).toContain(refused.status);
    const count = await withTenantContext({}, (tx) =>
      tx.conference.count({ where: { organizationId: other } }),
    );
    expect(count).toBe(0);
  });
});
