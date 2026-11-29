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
import type { Prisma } from '@prisma/client';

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

/** The dates of one phase, or null when the conference does not have it. */
export function phaseOf(
  runtime: Pick<ConferenceRuntime, 'phases'>,
  kind: ConferencePhaseKind,
): ConferencePhaseDates | null {
  return runtime.phases.find((phase) => phase.kind === kind) ?? null;
}
