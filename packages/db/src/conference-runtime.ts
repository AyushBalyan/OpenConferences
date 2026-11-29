import {
  CONFERENCE_PHASE_KINDS,
  effectiveLocaleSettings,
  moduleStates,
  resolveConferenceSettings,
  type ConferenceModuleStates,
  type ConferencePhaseKind,
  type ConferenceSettingKey,
  type ConferenceSettings,
} from '@openconferences/schemas';
import type { Conference, Prisma } from '@prisma/client';

/**
 * Everything about a conference that decides how the product behaves for it:
 * its settings with defaults filled in, and the time zone and locale it really
 * uses after inheriting from its organisation.
 *
 * The API, the worker and the helpers in this package all read it through
 * here, so they cannot disagree about a default.
 */
export type ConferenceRuntime = {
  conferenceId: string;
  organizationId: string;
  settings: ConferenceSettings;
  /** Settings this conference has changed from the default. */
  overridden: ConferenceSettingKey[];
  /** Stored settings that were ignored because they are unknown or invalid. */
  ignoredSettings: string[];
  /** Every optional feature, on or off. */
  modules: ConferenceModuleStates;
  /** The dated phases the conference has, in order. */
  phases: ConferencePhaseDates[];
  timeZone: string;
  locale: string;
};

/** One phase with its dates as the server uses them. */
export type ConferencePhaseDates = {
  kind: ConferencePhaseKind;
  opensAt: Date | null;
  closesAt: Date | null;
};

type ConferenceRow = {
  id: string;
  organizationId: string;
  settings: unknown;
  modules: string[];
  phases: { kind: string; opensAt: Date | null; closesAt: Date | null }[];
  timeZone: string | null;
  locale: string | null;
};

type OrganizationRow = { timeZone: string; locale: string };

/** Builds the runtime from rows a caller has already loaded. */
export function conferenceRuntimeFrom(
  conference: ConferenceRow,
  organization: OrganizationRow,
): ConferenceRuntime {
  const resolved = resolveConferenceSettings(conference.settings);
  const { timeZone, locale } = effectiveLocaleSettings(conference, organization);
  return {
    conferenceId: conference.id,
    organizationId: conference.organizationId,
    settings: resolved.settings,
    overridden: resolved.overridden,
    ignoredSettings: resolved.ignored,
    modules: moduleStates(conference.modules),
    phases: CONFERENCE_PHASE_KINDS.flatMap((kind) => {
      const row = conference.phases.find((phase) => phase.kind === kind);
      return row ? [{ kind, opensAt: row.opensAt, closesAt: row.closesAt }] : [];
    }),
    timeZone,
    locale,
  };
}

/** The columns `conferenceRuntimeFrom` needs, for callers that write their own query. */
export const conferenceRuntimeSelect = {
  id: true,
  organizationId: true,
  settings: true,
  modules: true,
  phases: { select: { kind: true, opensAt: true, closesAt: true } },
  timeZone: true,
  locale: true,
  organization: { select: { timeZone: true, locale: true } },
} satisfies Prisma.ConferenceSelect;

/** Loads the runtime for one conference, or null when it does not exist. */
export async function loadConferenceRuntime(
  tx: Prisma.TransactionClient,
  conferenceId: string,
): Promise<ConferenceRuntime | null> {
  const conference = await tx.conference.findFirst({
    where: { id: conferenceId, deletedAt: null },
    select: conferenceRuntimeSelect,
  });
  if (!conference) return null;
  return conferenceRuntimeFrom(conference, conference.organization);
}

type PhaseRow = { kind: string; opensAt: Date | null; closesAt: Date | null };
type WithPhases = { phases: readonly PhaseRow[] };

/** Add to a conference query to load its phases with it. */
export const conferencePhasesSelect = {
  select: { kind: true, opensAt: true, closesAt: true },
} satisfies Prisma.Conference$phasesArgs;

/**
 * The date columns that phases replace. They stay in the database until
 * cutover, but code reads `phases` instead: see `ConferenceRecord`.
 */
export type LegacyConferenceDateColumn =
  | 'cfpOpensAt'
  | 'cfpClosesAt'
  | 'biddingOpensAt'
  | 'biddingClosesAt'
  | 'reviewDueAt'
  | 'rebuttalDueAt'
  | 'decisionDueAt'
  | 'cameraReadyDueAt'
  | 'registrationDueAt';

/**
 * A conference as the services use it: its phases come with it, and the old
 * date columns are hidden so that reading one is a type error.
 */
export type ConferenceRecord = Omit<Conference, LegacyConferenceDateColumn> & {
  phases: PhaseRow[];
};

/** The dates of one phase, or null when the conference does not have it. */
export function phaseOf(conference: WithPhases, kind: ConferencePhaseKind): PhaseRow | null {
  return conference.phases.find((phase) => phase.kind === kind) ?? null;
}

/** When a phase closes, or null when it has no closing date or does not exist. */
export function phaseClosesAt(conference: WithPhases, kind: ConferencePhaseKind): Date | null {
  return phaseOf(conference, kind)?.closesAt ?? null;
}

/** When a phase opens, or null when it has no opening date or does not exist. */
export function phaseOpensAt(conference: WithPhases, kind: ConferencePhaseKind): Date | null {
  return phaseOf(conference, kind)?.opensAt ?? null;
}

/** The submission window in the shape the status rule takes. */
export function submissionWindowOf<S extends string>(
  conference: WithPhases & { status: S },
): { status: S; cfpOpensAt: Date | null; cfpClosesAt: Date | null } {
  return {
    status: conference.status,
    cfpOpensAt: phaseOpensAt(conference, 'SUBMISSION'),
    cfpClosesAt: phaseClosesAt(conference, 'SUBMISSION'),
  };
}
