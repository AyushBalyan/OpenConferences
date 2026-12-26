import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { generateId, prisma, withTenantContext } from '@openconferences/db';
import {
  bootTestApp,
  createConference,
  createOrganization,
  createUserWithSession,
  grantRoles,
  setModules,
  uniqueSuffix,
  type SessionUser,
  type TestConference,
} from '../kit/index.ts';

const DAY_MS = 86_400_000;

/**
 * Two things the new author screens need (Phase 4 step 2): changing the
 * corresponding author of a draft in one call, and saving the note about a
 * revision before the revised PDF is uploaded.
 */
describe('Author changes', () => {
  let app: INestApplication;
  let organizationId = '';
  let open: TestConference;
  let closed: TestConference;
  let organiser: SessionUser;
  let author: SessionUser;
  let stranger: SessionUser;

  const api = () => request(app.getHttpServer());

  /** A paper by the author with a second, unlinked co-author. */
  async function paper(conference: TestConference, status: 'DRAFT' | 'SUBMITTED') {
    const paperId = generateId();
    const first = generateId();
    const second = generateId();
    await withTenantContext({}, async (tx) => {
      await tx.paper.create({
        data: {
          id: paperId,
          organizationId,
          conferenceId: conference.id,
          trackId: conference.trackId,
          submittedById: author.userId,
          title: `Paper ${uniqueSuffix()}`,
          abstract: 'Abstract',
          keywords: ['authors'],
          status,
          submittedAt: status === 'DRAFT' ? null : new Date(),
        },
      });
      await tx.authorship.createMany({
        data: [
          {
            id: first,
            paperId,
            userId: author.userId,
            fullName: 'First Author',
            email: `first-${uniqueSuffix()}@example.com`,
            order: 1,
            isCorresponding: true,
          },
          {
            id: second,
            paperId,
            userId: null,
            fullName: 'Second Author',
            email: `second-${uniqueSuffix()}@example.com`,
            order: 2,
            isCorresponding: false,
          },
        ],
      });
    });
    return { paperId, first, second };
  }

  beforeAll(async () => {
    app = await bootTestApp();
    organizationId = (await createOrganization()).id;
    open = await createConference({
      organizationId,
      overrides: {
        status: 'CFP_OPEN',
        cfpOpensAt: new Date(Date.now() - DAY_MS),
        cfpClosesAt: new Date(Date.now() + 30 * DAY_MS),
      },
    });
    closed = await createConference({
      organizationId,
      overrides: {
        status: 'CFP_CLOSED',
        cfpOpensAt: new Date(Date.now() - 30 * DAY_MS),
        cfpClosesAt: new Date(Date.now() - DAY_MS),
      },
    });
    const person = (label: string, twoFactorEnabled = false) =>
      createUserWithSession(app, `changes-${label}-${uniqueSuffix()}@example.com`, label, {
        twoFactorEnabled,
      });
    organiser = await person('organiser', true);
    author = await person('author');
    stranger = await person('stranger');
    for (const conference of [open, closed]) {
      await grantRoles({
        userId: organiser.userId,
        organizationId,
        conferenceId: conference.id,
        roles: ['ORGANIZER'],
      });
      for (const user of [author, stranger])
        await grantRoles({
          userId: user.userId,
          organizationId,
          conferenceId: conference.id,
          roles: ['AUTHOR'],
        });
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('the corresponding author of a draft', () => {
    const url = (paperId: string, authorshipId: string) =>
      `/api/v1/conferences/${open.id}/papers/${paperId}/authorships/${authorshipId}/corresponding`;

    it('moves to another author in one call, leaving exactly one', async () => {
      const { paperId, first, second } = await paper(open, 'DRAFT');
      const res = await api().post(url(paperId, second)).set('Cookie', author.cookie);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(
        res.body.map((row: { id: string; isCorresponding: boolean }) => [
          row.id,
          row.isCorresponding,
        ]),
      ).toEqual([
        [first, false],
        [second, true],
      ]);

      // Asking again for the same author changes nothing.
      const again = await api().post(url(paperId, second)).set('Cookie', author.cookie);
      expect(again.status).toBe(200);
      expect(await prisma.authorship.count({ where: { paperId, isCorresponding: true } })).toBe(1);
    });

    it('is refused once the paper is submitted, for a stranger, and for an unknown author', async () => {
      const submitted = await paper(open, 'SUBMITTED');
      const late = await api()
        .post(url(submitted.paperId, submitted.second))
        .set('Cookie', author.cookie);
      expect(late.status).toBe(409);

      const draft = await paper(open, 'DRAFT');
      const other = await api()
        .post(url(draft.paperId, draft.second))
        .set('Cookie', stranger.cookie);
      expect([403, 404]).toContain(other.status);

      const unknown = await api()
        .post(url(draft.paperId, generateId()))
        .set('Cookie', author.cookie);
      expect(unknown.status).toBe(404);
      expect(
        await prisma.authorship.findFirst({
          where: { paperId: draft.paperId, isCorresponding: true },
          select: { id: true },
        }),
      ).toEqual({ id: draft.first });
    });
  });

  describe('the note about a revision', () => {
    const url = (paperId: string) =>
      `/api/v1/conferences/${closed.id}/papers/${paperId}/revision-note`;

    /** A paper whose authors have been asked to revise. */
    async function askedToRevise(notified = true) {
      const { paperId } = await paper(closed, 'SUBMITTED');
      const decided = await api()
        .post(`/api/v1/conferences/${closed.id}/papers/${paperId}/decision`)
        .set('Cookie', organiser.cookie)
        // A decision is sent to the authors at once unless it is held back.
        .send({ outcome: 'MINOR_REVISION', version: 0, notify: notified });
      expect(decided.status, JSON.stringify(decided.body)).toBe(201);
      return paperId;
    }

    beforeAll(async () => {
      await setModules(closed.id, { revisions: true });
    });

    it('is saved, read back and cleared by its authors, without changing the paper', async () => {
      const paperId = await askedToRevise();
      const before = await prisma.paper.findUniqueOrThrow({ where: { id: paperId } });

      const empty = await api().get(url(paperId)).set('Cookie', author.cookie);
      expect(empty.status).toBe(200);
      expect(empty.body).toEqual({ note: '' });

      const saved = await api()
        .put(url(paperId))
        .set('Cookie', author.cookie)
        .send({ note: 'We redid the tide-gauge comparison.' });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      const read = await api().get(url(paperId)).set('Cookie', author.cookie);
      expect(read.body).toEqual({ note: 'We redid the tide-gauge comparison.' });

      const after = await prisma.paper.findUniqueOrThrow({ where: { id: paperId } });
      expect(after.version).toBe(before.version);
      expect(after.status).toBe(before.status);

      const cleared = await api()
        .put(url(paperId))
        .set('Cookie', author.cookie)
        .send({ note: '  ' });
      expect(cleared.body).toEqual({ note: '' });
      expect(
        (await prisma.paper.findUniqueOrThrow({ where: { id: paperId } })).revisionNoteDraft,
      ).toBeNull();
    });

    it('is not for anyone but the authors', async () => {
      const paperId = await askedToRevise();
      await api().put(url(paperId)).set('Cookie', author.cookie).send({ note: 'Ours.' });

      for (const cookie of [stranger.cookie, organiser.cookie]) {
        const read = await api().get(url(paperId)).set('Cookie', cookie);
        expect([403, 404]).toContain(read.status);
        const write = await api().put(url(paperId)).set('Cookie', cookie).send({ note: 'Theirs.' });
        expect([403, 404]).toContain(write.status);
      }
      expect(
        (await prisma.paper.findUniqueOrThrow({ where: { id: paperId } })).revisionNoteDraft,
      ).toBe('Ours.');
    });

    it('cannot be written when no revision is asked for, or before the authors are told', async () => {
      const { paperId: plain } = await paper(closed, 'SUBMITTED');
      const early = await api()
        .put(url(plain))
        .set('Cookie', author.cookie)
        .send({ note: 'Early.' });
      expect(early.status).toBe(409);

      const untold = await askedToRevise(false);
      const hidden = await api()
        .put(url(untold))
        .set('Cookie', author.cookie)
        .send({ note: 'Hm.' });
      expect(hidden.status).toBe(404);

      const long = await api()
        .put(url(await askedToRevise()))
        .set('Cookie', author.cookie)
        .send({ note: 'x'.repeat(10001) });
      expect(long.status).toBe(400);
    });

    it('is refused when revisions are switched off', async () => {
      const paperId = await askedToRevise();
      await setModules(closed.id, { revisions: false });
      const res = await api().put(url(paperId)).set('Cookie', author.cookie).send({ note: 'Off.' });
      await setModules(closed.id, { revisions: true });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('MODULE_OFF');
    });
  });
});
