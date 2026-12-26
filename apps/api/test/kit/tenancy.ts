import { generateId, withTenantContext, type Prisma } from '@openconferences/db';
import {
  DEFAULT_CONFERENCE_MODULES,
  LEGACY_CONFERENCE_MODULES,
  applyConferenceModulesPatch,
  type ConferenceModulesPatch,
} from '@openconferences/schemas';

const DAY_MS = 86_400_000;

/** A unique, readable suffix so parallel test files never collide on slugs. */
export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type TestOrganization = { id: string; slug: string; name: string };

export async function createOrganization(
  overrides: Partial<TestOrganization> = {},
): Promise<TestOrganization> {
  const organization = {
    id: overrides.id ?? generateId(),
    slug: overrides.slug ?? `test-org-${uniqueSuffix()}`,
    name: overrides.name ?? 'Test Organisation',
  };
  await withTenantContext({}, (tx) => tx.organization.create({ data: organization }));
  return organization;
}

/**
 * The shape a conference is given before any test changes it.
 *
 * - `default`: exactly what creating a conference through the API produces
 *   today. Nothing configured, no dates, one main track.
 * - `legacy`: a conference set up the way the live ones are: every date set,
 *   a full fee schedule with an early price, and the registration deadline
 *   held in two places with different values, as the settings audit found.
 *
 * Later Phase 2 steps extend both presets as modules, settings and phases
 * arrive. A test that passes under `legacy` before a change must still pass
 * under `legacy` after it.
 */
export type ConferencePreset = 'default' | 'legacy';

export type ConferenceOverrides = Partial<
  Omit<Prisma.ConferenceUncheckedCreateInput, 'id' | 'organizationId'>
>;

export type TestConference = {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  /** The main track created with the conference. */
  trackId: string;
};

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

/** Fees in minor units, shaped like a live conference's fee schedule. */
export function legacyFeeSchedule(): Prisma.InputJsonObject {
  return {
    currency: 'USD',
    earlyBirdEndsAt: daysFromNow(30).toISOString(),
    registrationDeadlineAt: daysFromNow(42).toISOString(),
    additionalPaperMinor: 5000,
    domesticInrPerUsd: 95,
    matrix: {
      REGULAR: { EARLY: 12500, REGULAR: 15000 },
      STUDENT: { EARLY: 7500, REGULAR: 10000 },
    },
  };
}

function presetData(preset: ConferencePreset): ConferenceOverrides {
  // A new conference starts from the registry defaults, as the API creates it.
  if (preset === 'default') return { settings: {}, modules: [...DEFAULT_CONFERENCE_MODULES] };
  return {
    // What existing conferences were given when each fixed value became a setting.
    settings: { 'submission.maxPapersPerCorrespondingAuthor': 2 },
    modules: [...LEGACY_CONFERENCE_MODULES],
    status: 'CFP_CLOSED',
    blindingMode: 'SINGLE',
    cfpOpensAt: daysFromNow(-60),
    cfpClosesAt: daysFromNow(-20),
    biddingOpensAt: daysFromNow(-19),
    biddingClosesAt: daysFromNow(-12),
    reviewDueAt: daysFromNow(10),
    rebuttalDueAt: daysFromNow(15),
    decisionDueAt: daysFromNow(20),
    cameraReadyDueAt: daysFromNow(40),
    // Deliberately later than the fee schedule's deadline, as in production.
    registrationDueAt: daysFromNow(45),
    feeSchedule: legacyFeeSchedule(),
  };
}

export async function createConference(input: {
  organizationId: string;
  preset?: ConferencePreset;
  overrides?: ConferenceOverrides;
  id?: string;
}): Promise<TestConference> {
  const id = input.id ?? generateId();
  const trackId = generateId();
  const suffix = uniqueSuffix();
  const slug = (input.overrides?.slug as string | undefined) ?? `test-conf-${suffix}`;
  const name = (input.overrides?.name as string | undefined) ?? 'Test Conference';

  await withTenantContext({}, async (tx) => {
    await tx.conference.create({
      data: {
        authorJoinToken: generateId(),
        ...presetData(input.preset ?? 'default'),
        ...input.overrides,
        id,
        organizationId: input.organizationId,
        slug,
        name,
      },
    });
    await tx.track.create({
      data: {
        id: trackId,
        conferenceId: id,
        organizationId: input.organizationId,
        slug: 'main',
        name: 'Main Track',
      },
    });
  });

  return { id, organizationId: input.organizationId, slug, name, trackId };
}

export type TestRole =
  'PLATFORM_ADMIN' | 'ORG_ADMIN' | 'ORGANIZER' | 'CHAIR' | 'REVIEWER' | 'AUTHOR';

/** Gives a user roles in a conference, or across the organisation when no
 * conference is named. Returns the membership ID. */
export async function grantRoles(input: {
  userId: string;
  organizationId: string;
  conferenceId?: string;
  roles: TestRole[];
}): Promise<string> {
  const membershipId = generateId();
  await withTenantContext({}, (tx) =>
    tx.membership.create({
      data: {
        id: membershipId,
        userId: input.userId,
        organizationId: input.organizationId,
        conferenceId: input.conferenceId ?? null,
        scope: input.conferenceId ? 'CONFERENCE' : 'ORGANIZATION',
        roles: { create: input.roles.map((role) => ({ id: generateId(), role })) },
      },
    }),
  );
  return membershipId;
}

/** Switches modules on or off for a conference, straight in the database. */
export async function setModules(
  conferenceId: string,
  changes: ConferenceModulesPatch,
): Promise<void> {
  await withTenantContext({}, async (tx) => {
    const conference = await tx.conference.findUniqueOrThrow({
      where: { id: conferenceId },
      select: { modules: true },
    });
    const { modules, problems } = applyConferenceModulesPatch(conference.modules, changes);
    if (problems.length > 0) throw new Error(problems.join('. '));
    await tx.conference.update({ where: { id: conferenceId }, data: { modules } });
  });
}
