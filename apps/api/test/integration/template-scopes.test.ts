import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateId, prisma, resolveNotificationTemplate } from '@openconferences/db';
import { createConference, createOrganization, type TestConference } from '../kit/index.ts';

/** One template lookup, three levels: conference, organisation, platform. */
describe('Email template levels', () => {
  const key = `test.scope_${Date.now().toString(36)}`;
  let organizationId = '';
  let conference: TestConference;
  let other: TestConference;

  const row = (data: {
    organizationId?: string | null;
    conferenceId?: string | null;
    version?: number;
    subject: string;
    enabled?: boolean;
  }) =>
    prisma.notificationTemplate.create({
      data: {
        id: generateId(),
        key,
        version: data.version ?? 1,
        subject: data.subject,
        bodyHtml: '<p>Body</p>',
        organizationId: data.organizationId ?? null,
        conferenceId: data.conferenceId ?? null,
        enabled: data.enabled ?? true,
      },
    });

  const resolve = (conferenceId?: string) =>
    resolveNotificationTemplate(prisma, { key, organizationId, conferenceId });

  beforeAll(async () => {
    organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
    other = await createConference({ organizationId });
  });

  afterAll(async () => {
    await prisma.notificationTemplate.deleteMany({ where: { key } });
  });

  it('falls back from conference to organisation to platform', async () => {
    expect((await resolve(conference.id)).status).toBe('missing');

    await row({ subject: 'Platform' });
    const platform = await resolve(conference.id);
    expect(platform.status === 'found' && platform.template.subject).toBe('Platform');

    await row({ organizationId, subject: 'Organisation' });
    const organisation = await resolve(conference.id);
    expect(organisation.status === 'found' && organisation.template.subject).toBe('Organisation');

    await row({ organizationId, conferenceId: conference.id, subject: 'Conference' });
    const own = await resolve(conference.id);
    expect(own.status === 'found' && own.template.subject).toBe('Conference');

    // Another conference of the same organisation still gets the organisation's.
    const neighbour = await resolve(other.id);
    expect(neighbour.status === 'found' && neighbour.template.subject).toBe('Organisation');
  });

  it('takes the newest version within a level', async () => {
    await row({
      organizationId,
      conferenceId: conference.id,
      version: 2,
      subject: 'Conference v2',
    });

    const resolved = await resolve(conference.id);
    expect(resolved.status === 'found' && resolved.template.subject).toBe('Conference v2');
  });

  it('sends nothing where a conference switched the email off, without falling back', async () => {
    await row({
      organizationId,
      conferenceId: other.id,
      subject: 'Off',
      enabled: false,
    });

    expect(await resolve(other.id)).toEqual({ status: 'switched_off', level: 'conference' });
  });

  it('allows one row per level for the same key and version, and no more', async () => {
    // Version 1 already exists on all three levels above, which the old rule refused.
    await expect(row({ subject: 'Platform again' })).rejects.toThrow();
    await expect(row({ organizationId, subject: 'Organisation again' })).rejects.toThrow();
    await expect(
      row({ organizationId, conferenceId: conference.id, subject: 'Conference again' }),
    ).rejects.toThrow();
  });

  it('refuses a conference template without its organisation', async () => {
    await expect(
      row({ conferenceId: conference.id, version: 9, subject: 'Orphan' }),
    ).rejects.toThrow();
  });
});
