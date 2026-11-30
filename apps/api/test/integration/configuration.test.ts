import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { loadConferenceRuntime, prisma, withTenantContext } from '@openconferences/db';
import {
  asApiRole,
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
} from '../kit/index.ts';

describe('Conference configuration', () => {
  let app: INestApplication;
  let organizationId = '';
  let conferenceId = '';
  let organizerCookie = '';
  let chairCookie = '';
  let authorCookie = '';

  const read = (cookie: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/conferences/${conferenceId}/configuration`)
      .set('Cookie', cookie);

  const change = (cookie: string, body: unknown) =>
    request(app.getHttpServer())
      .patch(`/api/v1/conferences/${conferenceId}/configuration`)
      .set('Cookie', cookie)
      .send(body as object);

  beforeAll(async () => {
    app = await bootTestApp();
    const organization = await createOrganization();
    organizationId = organization.id;
    conferenceId = (await createConference({ organizationId })).id;

    const member = async (label: string, role: 'ORGANIZER' | 'CHAIR' | 'AUTHOR') => {
      const user = await createUserWithSession(
        app,
        `config-${label}-${uniqueSuffix()}@example.com`,
        `Config ${label}`,
        { twoFactorEnabled: role !== 'AUTHOR' },
      );
      await grantRoles({ userId: user.userId, organizationId, conferenceId, roles: [role] });
      return user.cookie;
    };
    organizerCookie = await member('organizer', 'ORGANIZER');
    chairCookie = await member('chair', 'CHAIR');
    authorCookie = await member('author', 'AUTHOR');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('gives a conference with nothing changed every default', async () => {
    const res = await read(organizerCookie);

    expect(res.status).toBe(200);
    expect(res.body.overridden).toEqual([]);
    expect(res.body.settings).toMatchObject({
      'review.assignmentWindowDays': 7,
      'review.minimumReviews': 1,
      'submission.maxPapersPerCorrespondingAuthor': null,
      'submission.manuscriptMaxMegabytes': 50,
      'reminders.leadDays': 3,
      'registration.graceDays': 7,
      'registration.withdrawUnpaidPapers': false,
      'appearance.theme': 'classic',
      'appearance.brandColour': null,
    });
  });

  it('lets a chair read the settings but not change them', async () => {
    const current = await read(chairCookie);
    expect(current.status).toBe(200);

    const res = await change(chairCookie, {
      version: current.body.version,
      settings: { 'review.minimumReviews': 2 },
    });
    expect(res.status).toBe(403);
  });

  it('does not let an author read or change the settings', async () => {
    expect((await read(authorCookie)).status).toBe(403);
    expect(
      (await change(authorCookie, { version: 0, settings: { 'review.minimumReviews': 2 } })).status,
    ).toBe(403);
  });

  it('changes only the settings that are sent and raises the version', async () => {
    const before = await read(organizerCookie);

    const first = await change(organizerCookie, {
      version: before.body.version,
      settings: { 'review.minimumReviews': 2 },
    });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(before.body.version + 1);
    expect(first.body.settings['review.minimumReviews']).toBe(2);
    expect(first.body.overridden).toEqual(['review.minimumReviews']);

    const second = await change(organizerCookie, {
      version: first.body.version,
      settings: { 'reminders.leadDays': 5 },
    });
    expect(second.status).toBe(200);
    expect(second.body.settings['review.minimumReviews']).toBe(2);
    expect(second.body.settings['reminders.leadDays']).toBe(5);
  });

  it('refuses a change based on an old version, and changes nothing', async () => {
    const current = await read(organizerCookie);

    const res = await change(organizerCookie, {
      version: current.body.version - 1,
      settings: { 'review.minimumReviews': 9 },
    });
    expect(res.status).toBe(409);

    const after = await read(organizerCookie);
    expect(after.body.settings['review.minimumReviews']).toBe(2);
    expect(after.body.version).toBe(current.body.version);
  });

  it('goes back to the default when a setting is sent as null', async () => {
    const current = await read(organizerCookie);

    const res = await change(organizerCookie, {
      version: current.body.version,
      settings: { 'reminders.leadDays': null },
    });
    expect(res.status).toBe(200);
    expect(res.body.settings['reminders.leadDays']).toBe(3);
    expect(res.body.overridden).toEqual(['review.minimumReviews']);
  });

  it.each([
    ['a setting that does not exist', { 'not.a.setting': 1 }],
    ['a value out of range', { 'reminders.leadDays': 0 }],
    ['a value of the wrong kind', { 'registration.withdrawUnpaidPapers': 'yes' }],
  ])('refuses %s', async (_label, settings) => {
    const current = await read(organizerCookie);
    const res = await change(organizerCookie, { version: current.body.version, settings });

    expect(res.status).toBe(400);
  });

  it('writes what changed, from what and to what, to the audit log', async () => {
    const entries = await prisma.auditLog.findMany({
      where: { conferenceId, action: 'conference.configuration_updated' },
      orderBy: { createdAt: 'asc' },
    });

    expect(entries).toHaveLength(3);
    expect(entries[0]?.diff).toEqual({
      changes: [{ key: 'review.minimumReviews', from: 1, to: 2 }],
      modules: [],
    });
    expect(entries[2]?.diff).toEqual({
      changes: [{ key: 'reminders.leadDays', from: 5, to: 3 }],
      modules: [],
    });
  });

  it('survives a stored value that is no longer valid by using the default', async () => {
    await prisma.conference.update({
      where: { id: conferenceId },
      data: { settings: { 'review.minimumReviews': 'three', 'gone.setting': true } },
    });

    const res = await read(organizerCookie);
    expect(res.status).toBe(200);
    expect(res.body.settings['review.minimumReviews']).toBe(1);
    expect(res.body.overridden).toEqual([]);
  });

  it('is served under the restricted database role the API uses in production', async () => {
    const res = await asApiRole(() => read(organizerCookie));
    expect(res.status).toBe(200);
  });

  it('gives the worker and other code the same settings through the shared loader', async () => {
    await prisma.conference.update({
      where: { id: conferenceId },
      data: { settings: { 'reminders.leadDays': 6 }, timeZone: 'America/Bogota' },
    });

    const runtime = await withTenantContext({}, (tx) => loadConferenceRuntime(tx, conferenceId));

    expect(runtime?.settings['reminders.leadDays']).toBe(6);
    expect(runtime?.settings['review.minimumReviews']).toBe(1);
    expect(runtime?.timeZone).toBe('America/Bogota');
    expect(runtime?.locale).toBe('en');
    expect(
      await withTenantContext({}, (tx) => loadConferenceRuntime(tx, organizationId)),
    ).toBeNull();
  });

  it('returns the look with the conference, and lets an organiser change it', async () => {
    const conference = () =>
      request(app.getHttpServer())
        .get(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', organizerCookie);

    // A conference with nothing chosen looks like the default theme.
    expect((await conference()).body.appearance).toEqual({
      style: 'blocks',
      theme: 'classic',
      brandColour: null,
    });

    const before = await read(organizerCookie);
    const changed = await change(organizerCookie, {
      version: before.body.version,
      settings: { 'appearance.theme': 'slate', 'appearance.brandColour': '#0f6e6e' },
    });
    expect(changed.status).toBe(200);
    // The style follows from the theme, and the colour is stored in one spelling.
    expect((await conference()).body.appearance).toEqual({
      style: 'ink',
      theme: 'slate',
      brandColour: '#0F6E6E',
    });

    const refused = await change(organizerCookie, {
      version: changed.body.version,
      settings: { 'appearance.theme': 'neon' },
    });
    expect(refused.status).toBe(400);
    const notAColour = await change(organizerCookie, {
      version: changed.body.version,
      settings: { 'appearance.brandColour': 'teal' },
    });
    expect(notAColour.status).toBe(400);

    const reset = await change(organizerCookie, {
      version: changed.body.version,
      settings: { 'appearance.theme': null, 'appearance.brandColour': null },
    });
    expect(reset.status).toBe(200);
    expect((await conference()).body.appearance.theme).toBe('classic');
  });
});
