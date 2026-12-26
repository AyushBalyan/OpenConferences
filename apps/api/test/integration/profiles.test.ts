import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { prisma } from '@openconferences/db';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  uniqueSuffix,
} from '../kit/index.ts';

describe('Organisation and conference profiles', () => {
  let app: INestApplication;
  let organizationId = '';
  let conferenceId = '';
  let adminCookie = '';
  let organizerCookie = '';
  let authorCookie = '';

  beforeAll(async () => {
    app = await bootTestApp();
    const organization = await createOrganization();
    organizationId = organization.id;
    const conference = await createConference({ organizationId });
    conferenceId = conference.id;

    const admin = await createUserWithSession(
      app,
      `profile-admin-${uniqueSuffix()}@example.com`,
      'Profile Admin',
      { twoFactorEnabled: true },
    );
    adminCookie = admin.cookie;
    await grantRoles({ userId: admin.userId, organizationId, roles: ['ORG_ADMIN'] });

    const organizer = await createUserWithSession(
      app,
      `profile-organizer-${uniqueSuffix()}@example.com`,
      'Profile Organizer',
      { twoFactorEnabled: true },
    );
    organizerCookie = organizer.cookie;
    await grantRoles({
      userId: organizer.userId,
      organizationId,
      conferenceId,
      roles: ['ORGANIZER'],
    });

    const author = await createUserWithSession(
      app,
      `profile-author-${uniqueSuffix()}@example.com`,
      'Profile Author',
    );
    authorCookie = author.cookie;
    await grantRoles({ userId: author.userId, organizationId, conferenceId, roles: ['AUTHOR'] });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('organisation', () => {
    it('starts with a neutral time zone and locale and nothing else filled in', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', adminCookie);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        timeZone: 'UTC',
        locale: 'en',
        legalName: null,
        address: null,
        taxNumber: null,
        contactEmail: null,
        senderName: null,
      });
    });

    it('saves the profile and leaves fields that were not sent as they were', async () => {
      const first = await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', adminCookie)
        .send({
          legalName: 'Example Research Society',
          address: '1 Example Street\nExample City',
          taxNumber: 'EX-123456',
          timeZone: 'Europe/Lisbon',
          locale: 'pt-PT',
          contactEmail: 'office@example.org',
          senderName: 'Example Research Society',
        });
      expect(first.status).toBe(200);
      expect(first.body.timeZone).toBe('Europe/Lisbon');

      const second = await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', adminCookie)
        .send({ senderName: 'The Society' });

      expect(second.status).toBe(200);
      expect(second.body).toMatchObject({
        legalName: 'Example Research Society',
        taxNumber: 'EX-123456',
        timeZone: 'Europe/Lisbon',
        locale: 'pt-PT',
        contactEmail: 'office@example.org',
        senderName: 'The Society',
      });
    });

    it('clears a field that is sent as null', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', adminCookie)
        .send({ taxNumber: null });

      expect(res.status).toBe(200);
      expect(res.body.taxNumber).toBeNull();
    });

    it.each([
      ['an unknown time zone', { timeZone: 'Mars/Olympus' }],
      ['a malformed locale', { locale: 'not a locale' }],
      ['a contact address that is not an email address', { contactEmail: 'nobody' }],
    ])('refuses %s', async (_label, body) => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', adminCookie)
        .send(body);

      expect(res.status).toBe(400);
    });

    it('does not let a conference organiser change the organisation', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/organizations/${organizationId}`)
        .set('Cookie', organizerCookie)
        .send({ legalName: 'Someone Else' });

      expect(res.status).toBe(403);
    });

    it('records the change in the audit log', async () => {
      const entry = await prisma.auditLog.findFirst({
        where: { organizationId, action: 'organization.updated' },
        orderBy: { createdAt: 'desc' },
      });

      expect(entry).not.toBeNull();
    });
  });

  describe('conference', () => {
    it('starts with nothing set, so it inherits from the organisation', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', organizerCookie);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        contactEmail: null,
        websiteUrl: null,
        timeZone: null,
        locale: null,
        invoicePrefix: null,
      });
    });

    it('saves its own contact address, website, time zone and invoice prefix', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', organizerCookie)
        .send({
          contactEmail: 'chairs@conference.example',
          websiteUrl: 'https://conference.example',
          timeZone: 'America/Bogota',
          invoicePrefix: 'EXAMPLE-27',
        });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        contactEmail: 'chairs@conference.example',
        websiteUrl: 'https://conference.example',
        timeZone: 'America/Bogota',
        locale: null,
        invoicePrefix: 'EXAMPLE-27',
      });
    });

    it('goes back to inheriting when its time zone is cleared', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', organizerCookie)
        .send({ timeZone: null });

      expect(res.status).toBe(200);
      expect(res.body.timeZone).toBeNull();
      expect(res.body.websiteUrl).toBe('https://conference.example');
    });

    it.each([
      ['a website that is not a web address', { websiteUrl: 'conference.example' }],
      ['an unknown time zone', { timeZone: 'Mars/Olympus' }],
      ['an invoice prefix with a space', { invoicePrefix: 'EX 27' }],
    ])('refuses %s', async (_label, body) => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', organizerCookie)
        .send(body);

      expect(res.status).toBe(400);
    });

    it('does not let an author change the conference profile', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/conferences/${conferenceId}`)
        .set('Cookie', authorCookie)
        .send({ websiteUrl: 'https://elsewhere.example' });

      expect(res.status).toBe(403);
    });
  });
});
