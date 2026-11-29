import { z } from 'zod';
import { isModuleOn, type ConferenceModuleKey } from './modules.js';

/**
 * The phase registry: every dated stage of a conference, defined once.
 *
 * A phase is a row with a kind, an optional opening date and a closing date.
 * A phase that belongs to a module exists only while that module is on, so a
 * conference that does not use bidding has no bidding dates at all.
 */

type PhaseDefinition = {
  label: string;
  /** What the closing date means, in words an organiser can read. */
  closes: string;
  /** Whether the phase has an opening date as well as a closing date. */
  hasOpening: boolean;
  /** The module the phase belongs to, or null when every conference has it. */
  module: ConferenceModuleKey | null;
};

function phase(definition: PhaseDefinition): PhaseDefinition {
  return definition;
}

/** In the order the phases happen. */
export const CONFERENCE_PHASES = {
  SUBMISSION: phase({
    label: 'Submission',
    closes: 'Last moment to submit a paper',
    hasOpening: true,
    module: null,
  }),
  BIDDING: phase({
    label: 'Reviewer bidding',
    closes: 'Last moment for reviewers to bid',
    hasOpening: true,
    module: 'reviewerBidding',
  }),
  REVIEW: phase({
    label: 'Review',
    closes: 'Reviews are due',
    hasOpening: false,
    module: null,
  }),
  AUTHOR_RESPONSE: phase({
    label: 'Author response',
    closes: 'Author responses are due',
    hasOpening: false,
    module: 'authorResponse',
  }),
  DECISION: phase({
    label: 'Decision',
    closes: 'Decisions are due',
    hasOpening: false,
    module: null,
  }),
  FINAL_VERSION: phase({
    label: 'Final versions',
    closes: 'Final versions are due',
    hasOpening: false,
    module: 'finalVersions',
  }),
  EARLY_PRICE: phase({
    label: 'Early price',
    closes: 'The early price ends',
    hasOpening: false,
    module: 'registration',
  }),
  REGISTRATION: phase({
    label: 'Registration',
    closes: 'Last moment to register and pay',
    hasOpening: false,
    module: 'registration',
  }),
} as const;

export type ConferencePhaseKind = keyof typeof CONFERENCE_PHASES;

export const CONFERENCE_PHASE_KINDS = Object.keys(CONFERENCE_PHASES) as [
  ConferencePhaseKind,
  ...ConferencePhaseKind[],
];

export const conferencePhaseKindSchema = z.enum(CONFERENCE_PHASE_KINDS);

export const conferencePhaseSchema = z.object({
  kind: conferencePhaseKindSchema,
  opensAt: z.string().datetime().nullable(),
  closesAt: z.string().datetime().nullable(),
});

export type ConferencePhaseDto = z.infer<typeof conferencePhaseSchema>;

export const conferencePhasesSchema = z.object({
  /** The conference version to send back with a change. */
  version: z.number().int(),
  /** Only phases that have a date and whose module is on, in order. */
  phases: z.array(conferencePhaseSchema),
});

export type ConferencePhasesDto = z.infer<typeof conferencePhasesSchema>;

export const setConferencePhasesSchema = z.object({
  /** The version the change was based on. A stale version is refused. */
  version: z.number().int().nonnegative(),
  /**
   * The phases to change. A phase that is not sent stays as it is, and so does
   * a date that is not sent. A date sent as null is cleared.
   */
  phases: z
    .array(
      z.object({
        kind: conferencePhaseKindSchema,
        opensAt: z.string().datetime().nullable().optional(),
        closesAt: z.string().datetime().nullable().optional(),
      }),
    )
    .min(1)
    .refine(
      (phases) => new Set(phases.map((p) => p.kind)).size === phases.length,
      'Each phase can be sent only once',
    ),
});

export type SetConferencePhasesInput = z.infer<typeof setConferencePhasesSchema>;

/** Whether a conference with these modules has this phase. */
export function isPhaseAvailable(modules: readonly string[], kind: ConferencePhaseKind): boolean {
  const owner = CONFERENCE_PHASES[kind].module;
  return owner === null || isModuleOn(modules, owner);
}

type PhaseRow = { kind: string; opensAt: Date | null; closesAt: Date | null };

/** Stored rows as the API returns them: known kinds only, in order. */
export function orderedPhases(rows: readonly PhaseRow[]): ConferencePhaseDto[] {
  const byKind = new Map(rows.map((row) => [row.kind, row]));
  return CONFERENCE_PHASE_KINDS.flatMap((kind) => {
    const row = byKind.get(kind);
    if (!row) return [];
    return [
      {
        kind,
        opensAt: row.opensAt ? row.opensAt.toISOString() : null,
        closesAt: row.closesAt ? row.closesAt.toISOString() : null,
      },
    ];
  });
}
