import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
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

/**
 * The list of email templates an organiser sees: for each kind of email, the
 * product's wording in use, and the organisation's own when it has one.
 */
describe('Listing email templates', () => {
  let app: INestApplication;
  let conference: TestConference;
  let organiser: SessionUser;
  const key = 'review.thank_you';

  const base = () => `/api/v1/conferences/${conference.id}/notification-templates`;
  const list = async () => {
    const res = await request(app.getHttpServer())
      .get(base())
      .query({ limit: 100 })
      .set('Cookie', organiser.cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (
      res.body.data as Array<{
        id: string;
        key: string;
        organizationId: string | null;
        isActive: boolean;
        subject: string;
      }>
    ).filter((row) => row.key === key);
  };

  beforeAll(async () => {
    app = await bootTestApp();
    await ensureNotificationTemplates();
    const organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
    organiser = await createUserWithSession(
      app,
      `tpl-organiser-${uniqueSuffix()}@example.com`,
      'Template Organiser',
      { twoFactorEnabled: true },
    );
    await grantRoles({
      userId: organiser.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns the product wording in use, then the organisation’s own once it has one', async () => {
    const before = await list();
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({ organizationId: null, isActive: true });

    const variables = ['reviewerName', 'paperTitle', 'conferenceName'];
    const save = (subject: string) =>
      request(app.getHttpServer())
        .post(base())
        .set('Cookie', organiser.cookie)
        .send({ key, subject, bodyHtml: '<p>Thank you, {{reviewerName}}.</p>', variables });
    expect((await save('First wording')).status).toBe(201);
    expect((await save('Second wording')).status).toBe(201);

    const after = await list();
    expect(after.map((row) => row.organizationId === null)).toEqual([true, false]);
    expect(after[1]).toMatchObject({ subject: 'Second wording', isActive: true });

    // Switching the organisation's wording off leaves only the product's.
    const off = await request(app.getHttpServer())
      .patch(`${base()}/${after[1]!.id}`)
      .set('Cookie', organiser.cookie)
      .send({ isActive: false });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect((await list()).map((row) => row.organizationId)).toEqual([null]);
  });
});
