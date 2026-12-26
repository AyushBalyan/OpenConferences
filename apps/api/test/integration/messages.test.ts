import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, withTenantContext } from '@openconferences/db';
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
import { lastTestNotifications } from '../../src/messaging/notification.service.ts';

/**
 * A message from the people running a conference to its authors or its
 * reviewers (decision D22): who it reaches, who may send it, and that sending
 * it twice emails nobody twice.
 */
describe('Sending a message', () => {
  let app: INestApplication;
  let organizationId = '';
  let conference: TestConference;
  let chair: SessionUser;
  let reviewer: SessionUser;
  let author: SessionUser;
  const emails: Record<string, string> = {};

  const api = () => request(app.getHttpServer());
  const base = () => `/api/v1/conferences/${conference.id}`;
  const recipients = (audience: string, cookie = chair.cookie) =>
    api().get(`${base()}/messages/recipients`).query({ audience }).set('Cookie', cookie);
  const send = (body: Record<string, unknown>, cookie = chair.cookie) =>
    api().post(`${base()}/messages`).set('Cookie', cookie).send(body);
  const sent = () =>
    lastTestNotifications.filter((mail) => mail.templateKey === 'conference.message');

  async function paper(title: string, status: 'SUBMITTED' | 'DRAFT' | 'WITHDRAWN', email: string) {
    const paperId = generateId();
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: author.userId,
          title,
          abstract: 'Abstract',
          status,
          submittedAt: status === 'DRAFT' ? null : new Date(),
        },
      });
      await tx.authorship.create({
        data: {
          id: generateId(),
          paperId,
          fullName: 'Message Author',
          email,
          order: 1,
          isCorresponding: true,
        },
      });
    });
  }

  beforeAll(async () => {
    app = await bootTestApp();
    await ensureNotificationTemplates();
    organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
    const person = async (label: string, twoFactorEnabled = false) => {
      emails[label] = `msg-${label}-${uniqueSuffix()}@example.com`;
      return createUserWithSession(app, emails[label]!, `Message ${label}`, { twoFactorEnabled });
    };
    chair = await person('chair', true);
    reviewer = await person('reviewer');
    author = await person('author');
    await grantRoles({
      userId: chair.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['CHAIR'],
    });
    await grantRoles({
      userId: reviewer.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['REVIEWER'],
    });
    await grantRoles({
      userId: author.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['AUTHOR'],
    });
    emails.other = `msg-other-${uniqueSuffix()}@example.com`;
    await paper('First paper', 'SUBMITTED', emails.author!);
    await paper('Second paper', 'SUBMITTED', emails.author!);
    await paper('Third paper', 'SUBMITTED', emails.other!);
    await paper('A draft', 'DRAFT', `msg-draft-${uniqueSuffix()}@example.com`);
    await paper('Withdrawn', 'WITHDRAWN', `msg-gone-${uniqueSuffix()}@example.com`);
  });

  beforeEach(() => {
    lastTestNotifications.length = 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lists the corresponding authors of papers that were sent in, each once', async () => {
    const listed = await recipients('AUTHORS');
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    const byEmail = Object.fromEntries(
      listed.body.data.map((row: { email: string; papers: string[] }) => [row.email, row.papers]),
    );
    expect(Object.keys(byEmail).sort()).toEqual([emails.author, emails.other].sort());
    expect(byEmail[emails.author!]).toEqual(['First paper', 'Second paper']);
  });

  it('lists the reviewers', async () => {
    const listed = await recipients('REVIEWERS');
    expect(listed.body.data.map((row: { email: string }) => row.email)).toEqual([emails.reviewer]);
  });

  it('sends one email to each author, and nothing more when it is sent again', async () => {
    const body = {
      audience: 'AUTHORS',
      subject: 'The programme is out',
      body: 'First line.\nSecond line.',
      requestId: generateId(),
    };
    const first = await send(body);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ recipientCount: 2, queuedCount: 2 });
    expect(
      sent()
        .map((mail) => mail.to)
        .sort(),
    ).toEqual([emails.author, emails.other].sort());
    expect(sent()[0]!.subject).toBe('The programme is out');

    const again = await send(body);
    expect(again.body).toMatchObject({ recipientCount: 2, queuedCount: 0 });
    expect(sent()).toHaveLength(2);
  });

  it('sends to chosen people only, and refuses an address outside the audience', async () => {
    const chosen = await send({
      audience: 'REVIEWERS',
      to: [emails.reviewer],
      subject: 'One review left',
      body: 'Thank you.',
      requestId: generateId(),
    });
    expect(chosen.body).toMatchObject({ recipientCount: 1, queuedCount: 1 });

    const outside = await send({
      audience: 'REVIEWERS',
      to: [emails.author],
      subject: 'Hello',
      body: 'Hello.',
      requestId: generateId(),
    });
    expect(outside.status).toBe(400);
    expect(sent()).toHaveLength(1);
  });

  it('is for the people who run the conference', async () => {
    expect((await recipients('AUTHORS', reviewer.cookie)).status).toBe(403);
    const refused = await send(
      { audience: 'AUTHORS', subject: 'Hi', body: 'Hi.', requestId: generateId() },
      author.cookie,
    );
    expect(refused.status).toBe(403);
    expect(sent()).toHaveLength(0);
  });

  it('needs a subject and a body', async () => {
    const empty = await send({
      audience: 'AUTHORS',
      subject: ' ',
      body: '',
      requestId: generateId(),
    });
    expect(empty.status).toBe(400);
  });
});
