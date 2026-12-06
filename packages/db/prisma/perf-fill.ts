/**
 * Fills a LOCAL database to about the size of a busy production conference,
 * for timing queries (infra/perf/local-perf-db.sh). Everything is invented.
 * Running it again changes nothing. It refuses any database that is not on
 * this machine.
 */
import { prisma, generateId } from '../src/index.js';

const PAPERS = 300;
const REVIEWERS = 40;
const REVIEWS_PER_PAPER = 3;
const UPDATES = 3000;
const READ_UPDATES = 2500;
/** People and conferences that have nothing to do with the one being measured. */
const OTHER_CONFERENCES = 12;
const OTHER_MEMBERS_EACH = 150;

/** Fixed ids, so the timing script can name the conference and the organiser. */
export const PERF_IDS = {
  organization: '00000000-0000-4000-8000-0000000000a1',
  conference: '00000000-0000-4000-8000-0000000000c1',
  organiser: '00000000-0000-4000-8000-0000000000e1',
};

function assertLocal(): void {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
    throw new Error('perf-fill only runs against a local database whose name ends in _test');
  }
}

const ids = (count: number) => Array.from({ length: count }, () => generateId());

async function member(
  userId: string,
  organizationId: string,
  conferenceId: string,
  role: 'ORGANIZER' | 'CHAIR' | 'REVIEWER' | 'AUTHOR',
) {
  const id = generateId();
  return {
    membership: { id, userId, organizationId, conferenceId, scope: 'CONFERENCE' as const },
    grant: { id: generateId(), membershipId: id, role },
  };
}

async function main(): Promise<void> {
  assertLocal();
  if (await prisma.conference.findUnique({ where: { id: PERF_IDS.conference } })) {
    console.log('Already filled.');
    return;
  }

  const org = PERF_IDS.organization;
  const conf = PERF_IDS.conference;
  await prisma.organization.create({ data: { id: org, slug: 'perf-org', name: 'Perf Org' } });
  await prisma.conference.create({
    data: {
      id: conf,
      organizationId: org,
      slug: 'perf-conf',
      name: 'Perf Conference',
      authorJoinToken: generateId(),
      status: 'REVIEWING',
    },
  });
  const trackId = generateId();
  await prisma.track.create({
    data: { id: trackId, conferenceId: conf, organizationId: org, slug: 'main', name: 'Main' },
  });

  // People of the measured conference.
  const reviewerIds = ids(REVIEWERS);
  const authorIds = ids(20);
  const chairId = generateId();
  const people = [PERF_IDS.organiser, chairId, ...reviewerIds, ...authorIds];
  await prisma.user.createMany({
    data: people.map((id, index) => ({
      id,
      name: `Perf Person ${index}`,
      email: `perf-person-${index}@example.org`,
      emailVerified: true,
    })),
  });
  const mine = await Promise.all([
    member(PERF_IDS.organiser, org, conf, 'ORGANIZER'),
    member(chairId, org, conf, 'CHAIR'),
    ...reviewerIds.map((id) => member(id, org, conf, 'REVIEWER')),
    ...authorIds.map((id) => member(id, org, conf, 'AUTHOR')),
  ]);
  await prisma.membership.createMany({ data: mine.map((row) => row.membership) });
  await prisma.roleGrant.createMany({ data: mine.map((row) => row.grant) });

  // Unrelated conferences and their members, so membership lookups have a realistic table to search.
  for (let index = 0; index < OTHER_CONFERENCES; index += 1) {
    const otherOrg = generateId();
    const otherConf = generateId();
    await prisma.organization.create({
      data: { id: otherOrg, slug: `perf-other-org-${index}`, name: `Other Org ${index}` },
    });
    await prisma.conference.create({
      data: {
        id: otherConf,
        organizationId: otherOrg,
        slug: `perf-other-conf-${index}`,
        name: `Other Conference ${index}`,
        authorJoinToken: generateId(),
      },
    });
    const others = ids(OTHER_MEMBERS_EACH);
    await prisma.user.createMany({
      data: others.map((id, person) => ({
        id,
        name: `Other Person ${index}-${person}`,
        email: `perf-other-${index}-${person}@example.org`,
        emailVerified: true,
      })),
    });
    const rows = await Promise.all(
      others.map((id, person) =>
        member(id, otherOrg, otherConf, person % 3 === 0 ? 'REVIEWER' : 'AUTHOR'),
      ),
    );
    await prisma.membership.createMany({ data: rows.map((row) => row.membership) });
    await prisma.roleGrant.createMany({ data: rows.map((row) => row.grant) });
  }

  // Papers, each in review with three reviewers; two thirds of the reviews are in.
  const paperIds = ids(PAPERS);
  await prisma.paper.createMany({
    data: paperIds.map((id, index) => ({
      id,
      organizationId: org,
      conferenceId: conf,
      trackId,
      submittedById: authorIds[index % authorIds.length]!,
      title: `Perf paper ${index} on an invented subject`,
      abstract: 'An invented abstract. '.repeat(40),
      status: 'UNDER_REVIEW' as const,
      submittedAt: new Date(Date.UTC(2026, 9, 1 + (index % 28))),
    })),
  });
  await prisma.authorship.createMany({
    data: paperIds.flatMap((paperId, index) =>
      [0, 1].map((order) => ({
        id: generateId(),
        paperId,
        order,
        fullName: `Perf Author ${index}-${order}`,
        email: `perf-author-${index}-${order}@example.org`,
      })),
    ),
  });
  const rounds = paperIds.map((paperId) => ({ id: generateId(), paperId }));
  await prisma.reviewRound.createMany({
    data: rounds.map((round) => ({
      id: round.id,
      organizationId: org,
      conferenceId: conf,
      paperId: round.paperId,
      roundNumber: 1,
    })),
  });
  const assignments = rounds.flatMap((round, index) =>
    Array.from({ length: REVIEWS_PER_PAPER }, (_unused, slot) => ({
      id: generateId(),
      organizationId: org,
      conferenceId: conf,
      roundId: round.id,
      paperId: round.paperId,
      reviewerUserId: reviewerIds[(index * REVIEWS_PER_PAPER + slot) % REVIEWERS]!,
    })),
  );
  await prisma.reviewerAssignment.createMany({ data: assignments });
  await prisma.review.createMany({
    data: assignments.map((assignment, index) => ({
      id: generateId(),
      organizationId: org,
      conferenceId: conf,
      assignmentId: assignment.id,
      roundId: assignment.roundId,
      paperId: assignment.paperId,
      reviewerUserId: assignment.reviewerUserId,
      submittedAt: index % 3 === 2 ? null : new Date(Date.UTC(2026, 10, 1 + (index % 28))),
    })),
  });

  // Conference updates, most of them already read by the organiser.
  const updates = ids(UPDATES);
  for (let start = 0; start < UPDATES; start += 1000) {
    await prisma.conferenceUpdate.createMany({
      data: updates.slice(start, start + 1000).map((id, index) => ({
        id,
        organizationId: org,
        conferenceId: conf,
        kind: 'REVIEW_SUBMITTED',
        sourceId: generateId(),
        sourceVersion: 1,
        message: `Invented update ${start + index}`,
        subject: 'A review came in',
        paperId: paperIds[(start + index) % PAPERS]!,
      })),
    });
  }
  for (let start = 0; start < READ_UPDATES; start += 1000) {
    await prisma.inboxReadState.createMany({
      data: updates.slice(start, Math.min(start + 1000, READ_UPDATES)).map((sourceId) => ({
        id: generateId(),
        organizationId: org,
        conferenceId: conf,
        userId: PERF_IDS.organiser,
        kind: 'CONFERENCE',
        sourceId,
        readVersion: 1,
      })),
    });
  }
  console.log(
    `Filled: ${PAPERS} papers, ${assignments.length} reviews, ${UPDATES} updates, ` +
      `${people.length + OTHER_CONFERENCES * OTHER_MEMBERS_EACH} members.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
