/**
 * Demo data for the redesign database: one invented conference in the middle
 * of reviewing, with an invented person for each role, so every screen of the
 * new app has something to show.
 *
 *   pnpm redesign:seed:demo
 *
 * Nothing here comes from a real conference or person. Everyone signs in with
 * the password in DEMO_PASSWORD (.env.redesign), which is a local placeholder.
 * Running it again changes nothing. Loading the database client refuses any
 * DATABASE_URL that is not local.
 *
 * The papers have no file in the file store, so "Open the PDF" fails for them.
 */
import { generateId, prisma, withTenantContext } from '../src/index.js';

const DAY_MS = 86_400_000;
const days = (count: number): Date => new Date(Date.now() + count * DAY_MS);

const PASSWORD = process.env.DEMO_PASSWORD;

const ORGANISATION = { slug: 'example-research-society', name: 'Example Research Society' };
const CONFERENCE = {
  slug: 'example-symposium',
  name: 'Example Symposium on Coastal Data',
  numberPrefix: 'EXAMPLESYMPOSIUM',
};

type Role = 'ORG_ADMIN' | 'ORGANIZER' | 'CHAIR' | 'REVIEWER' | 'AUTHOR';

interface Person {
  key: string;
  name: string;
  email: string;
  affiliation: string;
  roles: Role[];
}

const PEOPLE: Person[] = [
  {
    key: 'admin',
    name: 'Olga Reyes',
    email: 'admin@example.org',
    affiliation: 'Example Research Society',
    roles: ['ORG_ADMIN'],
  },
  {
    key: 'organiser',
    name: 'Omar Haddad',
    email: 'organiser@example.org',
    affiliation: 'Harbour Institute',
    roles: ['ORGANIZER'],
  },
  {
    key: 'chair',
    name: 'Chidi Okafor',
    email: 'chair@example.org',
    affiliation: 'Delta University',
    roles: ['CHAIR'],
  },
  {
    key: 'reviewer1',
    name: 'Rana Lindqvist',
    email: 'reviewer1@example.org',
    affiliation: 'Estuary Lab',
    roles: ['REVIEWER'],
  },
  {
    key: 'reviewer2',
    name: 'Ravi Banerjee',
    email: 'reviewer2@example.org',
    affiliation: 'Harbour Institute',
    roles: ['REVIEWER'],
  },
  {
    key: 'reviewer3',
    name: 'Rosa Pereira',
    email: 'reviewer3@example.org',
    affiliation: 'Delta University',
    roles: ['REVIEWER'],
  },
  // One person with two roles, to show how they add up.
  {
    key: 'reviewer4',
    name: 'Ren Tanaka',
    email: 'reviewer4@example.org',
    affiliation: 'Tidewater College',
    roles: ['REVIEWER', 'AUTHOR'],
  },
  {
    key: 'author1',
    name: 'Nora Varga',
    email: 'author1@example.org',
    affiliation: 'Delta University',
    roles: ['AUTHOR'],
  },
  {
    key: 'author2',
    name: 'Ade Idowu',
    email: 'author2@example.org',
    affiliation: 'Estuary Lab',
    roles: ['AUTHOR'],
  },
  {
    key: 'author3',
    name: 'Pia Lindahl',
    email: 'author3@example.org',
    affiliation: 'Tidewater College',
    roles: ['AUTHOR'],
  },
];

const ROLE_WORDS: Record<Role, string> = {
  ORG_ADMIN: 'organisation admin',
  ORGANIZER: 'organiser',
  CHAIR: 'chair',
  REVIEWER: 'reviewer',
  AUTHOR: 'author',
};

/** The roles that must use the second sign-in step. */
const NEEDS_SIGN_IN_CODES: Role[] = ['ORG_ADMIN', 'ORGANIZER', 'CHAIR'];

type ReviewState = 'submitted' | 'draft' | 'none';

interface PaperSeed {
  number: string | null;
  title: string;
  abstract: string;
  keywords: string[];
  authors: string[];
  /** Reviewer key, how far their review has got, and days until it is due. */
  reviews: Array<[reviewer: string, state: ReviewState, dueInDays: number]>;
}

const PAPERS: PaperSeed[] = [
  {
    number: '2A7K',
    title: 'Tide-gauge anomaly detection with change-point models',
    abstract:
      'We detect anomalies in tide-gauge records with change-point models and compare the result against manual quality control at three stations.',
    keywords: ['tide gauges', 'anomaly detection', 'change-point models', 'time series'],
    authors: ['author1', 'author2'],
    reviews: [
      ['reviewer1', 'submitted', 10],
      ['reviewer2', 'submitted', 10],
    ],
  },
  {
    number: '3B8M',
    title: 'Mapping mangrove loss from radar time series',
    abstract:
      'A decade of radar imagery is used to map where mangrove cover was lost and where it returned.',
    keywords: ['remote sensing', 'radar', 'mangroves'],
    authors: ['author2'],
    reviews: [
      ['reviewer3', 'submitted', 10],
      ['reviewer1', 'none', -3],
    ],
  },
  {
    number: '4C9N',
    title: 'A shared vocabulary for coastal sensor metadata',
    abstract:
      'We propose a small shared vocabulary for describing coastal sensors, and test it on four existing networks.',
    keywords: ['metadata', 'data standards', 'sensors'],
    authors: ['author3'],
    reviews: [['reviewer2', 'none', 10]],
  },
  {
    number: '5D2P',
    title: 'Sediment plumes seen from low-cost cameras',
    abstract:
      'Fixed low-cost cameras are used to follow sediment plumes at a river mouth through two storm seasons.',
    keywords: ['sediment', 'cameras', 'citizen science'],
    authors: ['author1'],
    reviews: [],
  },
  {
    number: '6E3Q',
    title: 'Storm-surge ensembles on commodity GPUs',
    abstract:
      'An ensemble storm-surge model is ported to commodity GPUs and run at four times the usual member count.',
    keywords: ['storm surge', 'ocean modelling', 'GPUs'],
    authors: ['reviewer4', 'author3'],
    reviews: [
      ['reviewer3', 'draft', 2],
      ['reviewer2', 'none', 10],
    ],
  },
  {
    // Still a draft: its author has not submitted it.
    number: null,
    title: 'Calibrating drifting buoys without a reference',
    abstract:
      'Early notes on calibrating drifting buoys against each other when no reference station is in range.',
    keywords: ['buoys', 'calibration'],
    authors: ['author2'],
    reviews: [],
  },
];

async function hashPassword(password: string): Promise<string> {
  const { hashPassword: hash } = await import('better-auth/crypto');
  return hash(password);
}

async function main(): Promise<void> {
  if (!PASSWORD || PASSWORD.length < 8) {
    throw new Error('Set DEMO_PASSWORD (at least 8 characters). It is in .env.redesign.');
  }
  const passwordHash = await hashPassword(PASSWORD);

  const created = await withTenantContext({}, async (tx) => {
    const organisation =
      (await tx.organization.findFirst({ where: { slug: ORGANISATION.slug, deletedAt: null } })) ??
      (await tx.organization.create({ data: { id: generateId(), ...ORGANISATION } }));

    const existing = await tx.conference.findFirst({
      where: { organizationId: organisation.id, slug: CONFERENCE.slug, deletedAt: null },
    });
    if (existing) return false;

    const conferenceId = generateId();
    await tx.conference.create({
      data: {
        id: conferenceId,
        organizationId: organisation.id,
        slug: CONFERENCE.slug,
        name: CONFERENCE.name,
        authorJoinToken: generateId(),
        status: 'REVIEWING',
        blindingMode: 'SINGLE',
        cfpOpensAt: days(-60),
        cfpClosesAt: days(-20),
        reviewDueAt: days(10),
        decisionDueAt: days(20),
        websiteUrl: 'https://symposium.example',
        // Two reviews are enough to decide; everything else is the product default.
        settings: { 'review.minimumReviews': 2 },
        modules: ['revisions', 'finalVersions'],
      },
    });
    const trackId = generateId();
    await tx.track.create({
      data: {
        id: trackId,
        conferenceId,
        organizationId: organisation.id,
        slug: 'main',
        name: 'Main Track',
      },
    });

    const userIds = new Map<string, string>();
    for (const person of PEOPLE) {
      const found = await tx.user.findFirst({ where: { email: person.email, deletedAt: null } });
      const userId = found?.id ?? generateId();
      if (!found) {
        await tx.user.create({
          data: {
            id: userId,
            email: person.email,
            name: person.name,
            emailVerified: true,
            twoFactorEnabled: person.roles.some((role) => NEEDS_SIGN_IN_CODES.includes(role)),
            accounts: {
              create: {
                id: generateId(),
                accountId: userId,
                providerId: 'credential',
                password: passwordHash,
              },
            },
          },
        });
      }
      userIds.set(person.key, userId);

      const organisationRoles = person.roles.filter((role) => role === 'ORG_ADMIN');
      const conferenceRoles = person.roles.filter((role) => role !== 'ORG_ADMIN');
      if (organisationRoles.length > 0) {
        await tx.membership.create({
          data: {
            id: generateId(),
            userId,
            organizationId: organisation.id,
            scope: 'ORGANIZATION',
            roles: { create: organisationRoles.map((role) => ({ id: generateId(), role })) },
          },
        });
      }
      if (conferenceRoles.length > 0) {
        await tx.membership.create({
          data: {
            id: generateId(),
            userId,
            organizationId: organisation.id,
            conferenceId,
            scope: 'CONFERENCE',
            roles: { create: conferenceRoles.map((role) => ({ id: generateId(), role })) },
          },
        });
      }
    }
    const person = (key: string) => PEOPLE.find((item) => item.key === key)!;
    const userId = (key: string) => userIds.get(key)!;

    for (const paper of PAPERS) {
      const paperId = generateId();
      const submitter = userId(paper.authors[0]!);
      const submitted = paper.number !== null;
      const reviewing = paper.reviews.length > 0;

      await tx.paper.create({
        data: {
          id: paperId,
          organizationId: organisation.id,
          conferenceId,
          trackId,
          submittedById: submitter,
          title: paper.title,
          abstract: paper.abstract,
          keywords: paper.keywords,
          status: !submitted ? 'DRAFT' : reviewing ? 'UNDER_REVIEW' : 'SUBMITTED',
          submissionNumber: submitted ? `${CONFERENCE.numberPrefix}-${paper.number}` : null,
          submittedAt: submitted ? days(-25) : null,
          authorships: {
            create: paper.authors.map((key, index) => ({
              id: generateId(),
              userId: userId(key),
              order: index + 1,
              isCorresponding: index === 0,
              fullName: person(key).name,
              email: person(key).email,
              affiliation: person(key).affiliation,
            })),
          },
        },
      });
      if (!submitted) continue;

      const fileAssetId = generateId();
      const versionId = generateId();
      await tx.fileAsset.create({
        data: {
          id: fileAssetId,
          organizationId: organisation.id,
          uploadedById: submitter,
          bucket: process.env.S3_BUCKET ?? 'openconferences-redesign',
          objectKey: `demo/${paperId}/submission.pdf`,
          sizeBytes: BigInt(2_400_000),
          checksumSha256: 'demo',
          mimeType: 'application/pdf',
          originalFilename: 'manuscript.pdf',
          scanStatus: 'CLEAN',
        },
      });
      await tx.paperVersion.create({
        data: {
          id: versionId,
          paperId,
          fileAssetId,
          uploadedById: submitter,
          kind: 'SUBMISSION',
          versionNumber: 1,
        },
      });
      await tx.paper.update({ where: { id: paperId }, data: { currentVersionId: versionId } });

      const roundId = generateId();
      await tx.reviewRound.create({
        data: {
          id: roundId,
          organizationId: organisation.id,
          conferenceId,
          paperId,
          roundNumber: 1,
          reviewDueAt: days(10),
        },
      });

      for (const [reviewerKey, state, dueInDays] of paper.reviews) {
        const assignmentId = generateId();
        await tx.reviewerAssignment.create({
          data: {
            id: assignmentId,
            organizationId: organisation.id,
            conferenceId,
            roundId,
            paperId,
            reviewerUserId: userId(reviewerKey),
            status: state === 'submitted' ? 'COMPLETED' : 'ASSIGNED',
            dueAt: days(dueInDays),
          },
        });
        if (state === 'none') continue;
        await tx.review.create({
          data: {
            id: generateId(),
            organizationId: organisation.id,
            conferenceId,
            assignmentId,
            roundId,
            paperId,
            reviewerUserId: userId(reviewerKey),
            scores: { originality: 4, clarity: 3, significance: 4 },
            recommendation: 'WEAK_ACCEPT',
            confidence: 4,
            commentsToAuthors:
              'The method is sound and the evaluation is convincing. A comparison with a seasonal baseline would settle the main claim.',
            commentsToChairs: null,
            submittedAt: state === 'submitted' ? days(-2) : null,
          },
        });
      }
    }
    return true;
  });

  console.log(
    created
      ? `Demo conference "${CONFERENCE.name}" created.`
      : `Demo conference "${CONFERENCE.name}" already present.`,
  );
  console.log('Sign in as any of these with the password in DEMO_PASSWORD (.env.redesign):');
  for (const person of PEOPLE) {
    console.log(
      `  ${person.email.padEnd(24)} ${person.name}, ${person.roles.map((role) => ROLE_WORDS[role]).join(' and ')}`,
    );
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
