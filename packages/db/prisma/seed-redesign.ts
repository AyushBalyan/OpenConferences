/**
 * Seed for the redesign database: one invented organisation with one invented
 * conference. Nothing here comes from a real conference or organiser, and the
 * conference uses only default settings.
 *
 * Safe to run again: it creates what is missing, and keeps submissions open on
 * the invented conference so the author's submit flow can always be tried. It
 * changes nothing else.
 * Loading the database client refuses any DATABASE_URL that is not local.
 */
import { DEFAULT_CONFERENCE_MODULES } from '@openconferences/schemas';
import { generateId, prisma, withTenantContext } from '../src/index.js';

const ORGANISATION = {
  slug: 'example-research-society',
  name: 'Example Research Society',
};

const CONFERENCE = {
  slug: 'example-conference',
  name: 'Example Conference on Open Research',
};

const DAY_MS = 86_400_000;
/** Submissions are kept open for at least this many days from each run. */
const OPEN_FOR_DAYS = 60;

async function main(): Promise<void> {
  const result = await withTenantContext({}, async (tx) => {
    let organisationCreated = false;
    let organisation = await tx.organization.findFirst({
      where: { slug: ORGANISATION.slug, deletedAt: null },
    });
    if (!organisation) {
      organisation = await tx.organization.create({
        data: { id: generateId(), ...ORGANISATION },
      });
      organisationCreated = true;
    }

    let conferenceCreated = false;
    let conference = await tx.conference.findFirst({
      where: { organizationId: organisation.id, slug: CONFERENCE.slug, deletedAt: null },
    });
    if (!conference) {
      conference = await tx.conference.create({
        data: {
          id: generateId(),
          organizationId: organisation.id,
          authorJoinToken: generateId(),
          // Product defaults, as a conference created through the API gets.
          settings: {},
          modules: [...DEFAULT_CONFERENCE_MODULES],
          ...CONFERENCE,
        },
      });
      conferenceCreated = true;
    }

    // Open the submission window if it is missing or about to run out.
    const closesSoon =
      !conference.cfpClosesAt || conference.cfpClosesAt.getTime() < Date.now() + 7 * DAY_MS;
    if (conference.status !== 'CFP_OPEN' || closesSoon) {
      conference = await tx.conference.update({
        where: { id: conference.id },
        data: {
          status: 'CFP_OPEN',
          cfpOpensAt: conference.cfpOpensAt ?? new Date(Date.now() - DAY_MS),
          cfpClosesAt: new Date(Date.now() + OPEN_FOR_DAYS * DAY_MS),
          websiteUrl: conference.websiteUrl ?? 'https://conference.example',
        },
      });
    }

    // Kept at the product's defaults. A database made before settings existed
    // gave this conference the older limit of two papers per author.
    if (Object.keys((conference.settings ?? {}) as object).length > 0) {
      conference = await tx.conference.update({
        where: { id: conference.id },
        data: { settings: {} },
      });
    }

    // Registration is switched on with invented fees, so an accepted paper can
    // be registered and paid for with the test checkout. Everything else stays
    // at the product's defaults.
    const modules = new Set(conference.modules);
    const deadline = new Date(Date.now() + (OPEN_FOR_DAYS + 20) * DAY_MS);
    if (
      !modules.has('registration') ||
      !conference.registrationDueAt ||
      conference.registrationDueAt.getTime() < Date.now() + 7 * DAY_MS
    ) {
      conference = await tx.conference.update({
        where: { id: conference.id },
        data: {
          modules: [...modules.add('registration')],
          registrationDueAt: deadline,
          feeSchedule: {
            currency: 'EUR',
            earlyBirdEndsAt: new Date(Date.now() + OPEN_FOR_DAYS * DAY_MS).toISOString(),
            registrationDeadlineAt: deadline.toISOString(),
            matrix: {
              REGULAR: { EARLY: 12000, REGULAR: 15000 },
              STUDENT: { EARLY: 6000, REGULAR: 8000 },
            },
          },
        },
      });
    }

    // A date for final versions, so an accepted paper can take one.
    const finalVersionSoon =
      !conference.cameraReadyDueAt ||
      conference.cameraReadyDueAt.getTime() < Date.now() + 7 * DAY_MS;
    if (finalVersionSoon) {
      conference = await tx.conference.update({
        where: { id: conference.id },
        data: { cameraReadyDueAt: new Date(Date.now() + (OPEN_FOR_DAYS + 30) * DAY_MS) },
      });
    }

    return { organisation, organisationCreated, conference, conferenceCreated };
  });

  const state = (created: boolean): string => (created ? 'created' : 'already present');
  console.log(
    `Organisation "${result.organisation.name}" ${state(result.organisationCreated)}; ` +
      `conference "${result.conference.name}" ${state(result.conferenceCreated)}.`,
  );
  const webUrl = process.env.WEB_URL ?? 'http://localhost:3100';
  console.log(`Submit link: ${webUrl}/submit/${result.conference.authorJoinToken}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
