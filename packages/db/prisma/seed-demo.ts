/**
 * Demo data for the redesign database: two invented conferences and an
 * invented person for each role, so every screen of the new app has something
 * to show. The symposium is in the middle of reviewing. The workshop has sent
 * its decisions, so its papers are accepted, asked to revise, not accepted, or
 * waiting for the authors' response.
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
        modules: ['revisions', 'finalVersions', 'reminderDigests'],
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

const WORKSHOP = {
  slug: 'example-workshop',
  name: 'Example Workshop on River Data',
  numberPrefix: 'EXAMPLEWORKSHOP',
};

type WorkshopState = 'accepted' | 'revise' | 'rejected' | 'respond';

const WORKSHOP_PAPERS: Array<{
  number: string;
  title: string;
  abstract: string;
  keywords: string[];
  authors: string[];
  state: WorkshopState;
  message: string | null;
}> = [
  {
    number: '7F4R',
    title: 'Gap-filling river gauge records with neighbouring stations',
    abstract:
      'Missing days in river gauge records are filled from neighbouring stations, and the result is tested by hiding known days.',
    keywords: ['river gauges', 'gap filling', 'hydrology'],
    authors: ['author1', 'author2'],
    state: 'accepted',
    message:
      'Both reviewers recommend acceptance. Please address the note on station selection in the final version.',
  },
  {
    number: '8G5S',
    title: 'Flood extent from street-level photographs',
    abstract:
      'Photographs taken by residents during three floods are placed on a map and compared with the official flood extent.',
    keywords: ['floods', 'photographs', 'citizen science'],
    authors: ['author1'],
    state: 'revise',
    message:
      'The idea is strong, but the comparison with the official extent needs the uncertainty of the photograph locations. Please revise and say what changed.',
  },
  {
    number: '9H6T',
    title: 'A survey of open river temperature datasets',
    abstract: 'We list the open datasets of river temperature and compare how each is licensed.',
    keywords: ['river temperature', 'open data', 'survey'],
    authors: ['author1', 'author3'],
    state: 'rejected',
    message:
      'The reviewers found the survey useful but outside what the workshop publishes. We hope the reviews help you place it elsewhere.',
  },
  {
    number: '2J7V',
    title: 'Sediment load estimates from turbidity sensors',
    abstract:
      'Low-cost turbidity sensors are calibrated against sampled sediment load at two river stations.',
    keywords: ['sediment', 'turbidity', 'sensors'],
    authors: ['author1'],
    state: 'respond',
    message: null,
  },
];

const WORKSHOP_ROLES: Array<[key: string, role: Role]> = [
  ['organiser', 'ORGANIZER'],
  ['chair', 'CHAIR'],
  ['reviewer1', 'REVIEWER'],
  ['reviewer2', 'REVIEWER'],
  ['author1', 'AUTHOR'],
  ['author2', 'AUTHOR'],
  ['author3', 'AUTHOR'],
];

const WORKSHOP_REVIEWS = [
  'The method is clearly described and the test on hidden days is convincing. I would like to see how the choice of neighbouring stations affects the result.',
  'A useful contribution. The figures need units on every axis, and the related work misses two recent papers on the same question.',
];

/**
 * The second demo conference: decisions have been sent. It is added on its
 * own, so a database that already has the symposium gains it.
 */
async function seedWorkshop(): Promise<boolean> {
  return withTenantContext({}, async (tx) => {
    const organisation = await tx.organization.findFirst({
      where: { slug: ORGANISATION.slug, deletedAt: null },
    });
    if (!organisation) return false;
    const existing = await tx.conference.findFirst({
      where: { organizationId: organisation.id, slug: WORKSHOP.slug, deletedAt: null },
    });
    if (existing) return false;

    const userIds = new Map<string, string>();
    for (const person of PEOPLE) {
      const user = await tx.user.findFirst({ where: { email: person.email, deletedAt: null } });
      if (user) userIds.set(person.key, user.id);
    }
    const userId = (key: string) => userIds.get(key)!;
    const person = (key: string) => PEOPLE.find((item) => item.key === key)!;

    const conferenceId = generateId();
    await tx.conference.create({
      data: {
        id: conferenceId,
        organizationId: organisation.id,
        slug: WORKSHOP.slug,
        name: WORKSHOP.name,
        authorJoinToken: generateId(),
        status: 'DECISIONS',
        blindingMode: 'SINGLE',
        cfpOpensAt: days(-90),
        cfpClosesAt: days(-50),
        reviewDueAt: days(-15),
        rebuttalDueAt: days(7),
        decisionDueAt: days(-3),
        cameraReadyDueAt: days(30),
        registrationDueAt: days(21),
        websiteUrl: 'https://workshop.example',
        settings: { 'review.minimumReviews': 2 },
        // Everything an author can meet after a decision is switched on here.
        modules: ['revisions', 'finalVersions', 'authorResponse', 'registration'],
        feeSchedule: {
          currency: 'EUR',
          earlyBirdEndsAt: days(10).toISOString(),
          registrationDeadlineAt: days(21).toISOString(),
          matrix: {
            REGULAR: { EARLY: 12000, REGULAR: 15000 },
            STUDENT: { EARLY: 6000, REGULAR: 8000 },
          },
        },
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
    for (const [key, role] of WORKSHOP_ROLES) {
      await tx.membership.create({
        data: {
          id: generateId(),
          userId: userId(key),
          organizationId: organisation.id,
          conferenceId,
          scope: 'CONFERENCE',
          roles: { create: [{ id: generateId(), role }] },
        },
      });
    }

    for (const paper of WORKSHOP_PAPERS) {
      const paperId = generateId();
      const submitter = userId(paper.authors[0]!);
      const decided = paper.state === 'accepted' || paper.state === 'rejected';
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
          status: decided ? 'DECISION_MADE' : 'UNDER_REVIEW',
          submissionNumber: `${WORKSHOP.numberPrefix}-${paper.number}`,
          submittedAt: days(-55),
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

      const fileAssetId = generateId();
      const versionId = generateId();
      await tx.fileAsset.create({
        data: {
          id: fileAssetId,
          organizationId: organisation.id,
          uploadedById: submitter,
          bucket: process.env.S3_BUCKET ?? 'openconferences-redesign',
          objectKey: `demo/${paperId}/submission.pdf`,
          sizeBytes: BigInt(1_900_000),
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
          reviewDueAt: days(-15),
          reviewsReleasedAt: days(-4),
          rebuttalDueAt: paper.state === 'respond' ? days(7) : null,
          revisionDueAt: paper.state === 'revise' ? days(14) : null,
        },
      });
      for (const [index, reviewerKey] of ['reviewer1', 'reviewer2'].entries()) {
        const assignmentId = generateId();
        await tx.reviewerAssignment.create({
          data: {
            id: assignmentId,
            organizationId: organisation.id,
            conferenceId,
            roundId,
            paperId,
            reviewerUserId: userId(reviewerKey),
            status: 'COMPLETED',
            dueAt: days(-15),
          },
        });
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
            recommendation: paper.state === 'rejected' ? 'WEAK_REJECT' : 'WEAK_ACCEPT',
            confidence: 4,
            commentsToAuthors: WORKSHOP_REVIEWS[index]!,
            commentsToChairs: null,
            visibility: 'AUTHOR_VISIBLE',
            submittedAt: days(-16),
          },
        });
      }

      if (paper.state !== 'respond') {
        await tx.decision.create({
          data: {
            id: generateId(),
            organizationId: organisation.id,
            conferenceId,
            paperId,
            roundId,
            decidedById: userId('organiser'),
            outcome:
              paper.state === 'accepted'
                ? 'ACCEPT'
                : paper.state === 'rejected'
                  ? 'REJECT'
                  : 'MINOR_REVISION',
            rationale: paper.message,
            notifiedAt: days(-3),
            createdAt: days(-3),
          },
        });
      }
      if (paper.state === 'accepted') {
        // What the API opens for an accepted paper when registration is on.
        await tx.registration.create({
          data: {
            id: generateId(),
            organizationId: organisation.id,
            conferenceId,
            paperId,
            audience: 'REGULAR',
            currency: 'EUR',
            amountDueMinor: 0,
            status: 'PENDING',
            windowOpensAt: days(-3),
            deadlineAt: days(21),
          },
        });
      }
    }
    return true;
  });
}

/**
 * The demo organiser also runs the open conference made by seed-redesign, so
 * there is somebody who can decide the papers submitted to it.
 */
async function joinOpenConference(): Promise<void> {
  await withTenantContext({}, async (tx) => {
    const conference = await tx.conference.findFirst({
      where: { slug: 'example-conference', deletedAt: null },
    });
    const organiser = await tx.user.findFirst({
      where: { email: 'organiser@example.org', deletedAt: null },
    });
    if (!conference || !organiser) return;
    const member = await tx.membership.findFirst({
      where: { userId: organiser.id, conferenceId: conference.id },
    });
    if (member) return;
    await tx.membership.create({
      data: {
        id: generateId(),
        userId: organiser.id,
        organizationId: conference.organizationId,
        conferenceId: conference.id,
        scope: 'CONFERENCE',
        roles: { create: [{ id: generateId(), role: 'ORGANIZER' }] },
      },
    });
  });
}

main()
  .then(async () => {
    await joinOpenConference();
    const added = await seedWorkshop();
    console.log(
      added
        ? `Demo conference "${WORKSHOP.name}" created.`
        : `Demo conference "${WORKSHOP.name}" already present.`,
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
