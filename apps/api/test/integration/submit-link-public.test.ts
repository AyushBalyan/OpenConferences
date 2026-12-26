import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { getConfig } from '@openconferences/config/env';
import { generateId, prisma } from '@openconferences/db';
import { publicSubmitLinkSchema } from '@openconferences/schemas';
import { bootTestApp, createConference, createOrganization } from '../kit/index.ts';

const DAY_MS = 86_400_000;
const path = `${getConfig().api.basePath}/conferences/submit-link/public`;

/** The page behind a submit link is the only thing about a conference that needs no sign-in. */
describe('Public submit link', () => {
  let app: INestApplication;
  const tokens = { open: generateId(), notYet: generateId(), closed: generateId() };

  const read = (token: unknown) => request(app.getHttpServer()).post(path).send({ token });

  beforeAll(async () => {
    app = await bootTestApp();
    const organization = await createOrganization({ name: 'Public Link Society' });
    const window = (opens: number, closes: number) => ({
      status: 'CFP_OPEN' as const,
      cfpOpensAt: new Date(Date.now() + opens * DAY_MS),
      cfpClosesAt: new Date(Date.now() + closes * DAY_MS),
    });
    await createConference({
      organizationId: organization.id,
      overrides: {
        name: 'Open Conference',
        authorJoinToken: tokens.open,
        websiteUrl: 'https://open.example',
        timeZone: 'Europe/Lisbon',
        ...window(-1, 30),
      },
    });
    await createConference({
      organizationId: organization.id,
      overrides: { name: 'Early Conference', authorJoinToken: tokens.notYet, ...window(5, 30) },
    });
    await createConference({
      organizationId: organization.id,
      overrides: { name: 'Past Conference', authorJoinToken: tokens.closed, ...window(-30, -1) },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('names an open conference without any sign-in', async () => {
    const response = await read(tokens.open).expect(200);
    const body = publicSubmitLinkSchema.parse(response.body);
    expect(body).toMatchObject({
      state: 'OPEN',
      conferenceName: 'Open Conference',
      organizationName: 'Public Link Society',
      websiteUrl: 'https://open.example',
      timeZone: 'Europe/Lisbon',
    });
    expect(new Date(body.submissionsCloseAt!).getTime()).toBeGreaterThan(Date.now());
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns only the fields the page shows', async () => {
    const response = await read(tokens.open).expect(200);
    expect(Object.keys(response.body).sort()).toEqual(
      Object.keys(publicSubmitLinkSchema.shape).sort(),
    );
  });

  it('says when submissions have not opened yet, and falls back to the organisation time zone', async () => {
    const body = publicSubmitLinkSchema.parse((await read(tokens.notYet).expect(200)).body);
    expect(body.state).toBe('NOT_OPEN_YET');
    expect(body.conferenceName).toBe('Early Conference');
    expect(body.timeZone).toBe('UTC');
  });

  it('says when submissions have closed', async () => {
    const body = publicSubmitLinkSchema.parse((await read(tokens.closed).expect(200)).body);
    expect(body.state).toBe('CLOSED');
  });

  it('says nothing about a link that matches no conference', async () => {
    const body = publicSubmitLinkSchema.parse((await read(generateId()).expect(200)).body);
    expect(body).toEqual({
      state: 'INVALID',
      conferenceName: null,
      organizationName: null,
      websiteUrl: null,
      timeZone: null,
      submissionsOpenAt: null,
      submissionsCloseAt: null,
    });
  });

  it('refuses a link that is not a link', async () => {
    await read('not-a-token').expect(400);
    await request(app.getHttpServer()).post(path).send({}).expect(400);
  });

  it('refuses a request from another website', async () => {
    await read(tokens.open).set('Origin', 'https://elsewhere.example').expect(403);
    await read(tokens.open).set('Origin', new URL(getConfig().webUrl).origin).expect(200);
  });
});
