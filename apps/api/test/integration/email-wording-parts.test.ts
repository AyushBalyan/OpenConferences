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
 * Rewording an email without HTML: the parts an organisation may change come
 * back as plain text, are previewed, and are saved as its own wording, laid
 * out like the product's email.
 */
describe('Rewording an email as plain text', () => {
  let app: INestApplication;
  let conference: TestConference;
  let organiser: SessionUser;
  let chair: SessionUser;
  const key = 'review.thank_you';

  const base = () => `/api/v1/conferences/${conference.id}/email-wording`;
  const get = (emailKey = key, who = organiser) =>
    request(app.getHttpServer()).get(`${base()}/${emailKey}`).set('Cookie', who.cookie);
  const preview = (body: unknown) =>
    request(app.getHttpServer())
      .post(`${base()}/${key}/preview`)
      .set('Cookie', organiser.cookie)
      .send(body as object);
  const save = (body: unknown, who = organiser) =>
    request(app.getHttpServer())
      .put(`${base()}/${key}`)
      .set('Cookie', who.cookie)
      .send(body as object);

  beforeAll(async () => {
    app = await bootTestApp();
    await ensureNotificationTemplates();
    const organizationId = (await createOrganization()).id;
    conference = await createConference({ organizationId });
    const person = (label: string) =>
      createUserWithSession(
        app,
        `wording-${label}-${uniqueSuffix()}@example.com`,
        `Wording ${label}`,
        {
          twoFactorEnabled: true,
        },
      );
    organiser = await person('organiser');
    chair = await person('chair');
    await grantRoles({
      userId: organiser.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['ORGANIZER'],
    });
    await grantRoles({
      userId: chair.userId,
      organizationId,
      conferenceId: conference.id,
      roles: ['CHAIR'],
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('gives the standard wording as plain parts, with no HTML in them', async () => {
    const res = await get();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.own).toBeNull();
    expect(res.body.ownIsHtml).toBe(false);
    expect(res.body.variables).toContain('reviewerName');
    const { parts, subject } = res.body.standard;
    expect(subject).toContain('{{paperTitle}}');
    expect(parts.headline.length).toBeGreaterThan(0);
    expect(parts.opening.length).toBeGreaterThan(0);
    expect(JSON.stringify(parts)).not.toMatch(/<[a-z/]/i);
  });

  it('previews typed text as written: HTML is shown, not run, and line breaks are kept', async () => {
    const standard = (await get()).body.standard;
    const res = await preview({
      subject: 'Thank you, {{reviewerName}}',
      parts: {
        ...standard.parts,
        opening: ['Dear {{reviewerName}},', 'Two lines:\nthe <b>second</b> & last.'],
      },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.subject).toBe('Thank you, [reviewer name]');
    expect(res.body.html).toContain('Dear [reviewer name],');
    expect(res.body.html).toContain('Two lines:<br>the &lt;b&gt;second&lt;/b&gt; &amp; last.');
    // The product's own frame is still there.
    expect(res.body.html).toContain('<!DOCTYPE html>');
    expect(res.body.html).not.toContain('{{');
    expect(res.body.text).toContain('Dear [reviewer name],');
  });

  it('refuses a name the email cannot fill in', async () => {
    const standard = (await get()).body.standard;
    const res = await preview({
      subject: standard.subject,
      parts: { ...standard.parts, opening: ['Dear {{reviewerNam}},'] },
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('{{reviewerNam}}');
  });

  it('saves the wording as the organisation’s own, and gives it back to edit again', async () => {
    const standard = (await get()).body.standard;
    const wording = {
      subject: 'With thanks: {{paperTitle}}',
      parts: {
        headline: 'Thank you',
        opening: ['Dear {{reviewerName}},', 'Your review has reached us.'],
        closing: ['We hope to work with you again.'],
        buttonLabel: standard.parts.buttonLabel,
      },
    };
    const saved = await save(wording);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ key, isActive: true, subject: wording.subject });
    expect(saved.body.bodyHtml).toContain('Your review has reached us.');
    expect(saved.body.organizationId).not.toBeNull();

    const after = await get();
    expect(after.body.own).toEqual(wording);
    expect(after.body.ownIsHtml).toBe(false);
  });

  it('says so when the wording in use was written as HTML', async () => {
    const html = await request(app.getHttpServer())
      .post(`/api/v1/conferences/${conference.id}/notification-templates`)
      .set('Cookie', organiser.cookie)
      .send({
        key,
        subject: 'Thanks',
        bodyHtml: '<p>Thanks, {{reviewerName}}</p>',
        variables: ['reviewerName'],
      });
    expect(html.status, JSON.stringify(html.body)).toBe(201);
    const res = await get();
    expect(res.body.own).toBeNull();
    expect(res.body.ownIsHtml).toBe(true);
  });

  it('is for organisers, and only for emails the product sends', async () => {
    expect((await get(key, chair)).status).toBe(403);
    expect(
      (
        await save(
          { subject: 'x', parts: { headline: 'x', opening: [], closing: [], buttonLabel: null } },
          chair,
        )
      ).status,
    ).toBe(403);
    expect((await get('no.such_email')).status).toBe(404);
  });
});
