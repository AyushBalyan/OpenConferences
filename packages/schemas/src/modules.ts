import { z } from 'zod';

/**
 * The module registry: every optional feature of a conference, defined once.
 *
 * A module that is off is off for everyone in that conference: its routes are
 * refused, its emails and background jobs stop, and settings and phases that
 * belong to it are left out. Nothing already collected is deleted.
 *
 * The list was agreed in decision D14 (docs/redesign/BUILDING_BLOCKS.md).
 */

type ModuleDefinition = {
  label: string;
  /** One plain sentence an organiser can read. */
  description: string;
  /** Modules that must be on for this one to be switched on. */
  requires: readonly string[];
  /** Whether a conference created today starts with it on. */
  onByDefault: boolean;
};

function module_(definition: ModuleDefinition): ModuleDefinition {
  return definition;
}

export const CONFERENCE_MODULES = {
  reviewerBidding: module_({
    label: 'Reviewer bidding',
    description: 'Reviewers pick the papers they want before papers are assigned.',
    requires: [],
    onByDefault: false,
  }),
  conflictDeclaration: module_({
    label: 'Conflict declaration',
    description: 'Reviewers and organisers declare conflicts of interest with papers or authors.',
    requires: [],
    onByDefault: false,
  }),
  authorResponse: module_({
    label: 'Author response',
    description: 'Authors reply to their reviews before a decision is made.',
    requires: [],
    onByDefault: false,
  }),
  revisions: module_({
    label: 'Revisions',
    description: 'A paper can be sent back for a revised version and reviewed again.',
    requires: [],
    onByDefault: true,
  }),
  finalVersions: module_({
    label: 'Final versions',
    description: 'Authors of accepted papers upload a final version.',
    requires: [],
    onByDefault: true,
  }),
  registration: module_({
    label: 'Registration and payment',
    description: 'Accepted papers are registered and paid for through the conference.',
    requires: [],
    onByDefault: false,
  }),
  studentRate: module_({
    label: 'Student rate',
    description: 'Students pay a lower fee after their proof of status is checked.',
    requires: ['registration'],
    onByDefault: false,
  }),
  multipleTracks: module_({
    label: 'Multiple tracks',
    description: 'Authors choose one of several tracks when they submit.',
    requires: [],
    onByDefault: false,
  }),
  outreach: module_({
    label: 'Outreach campaigns',
    description: 'Organisers send invitation emails to lists of people outside the conference.',
    requires: [],
    onByDefault: false,
  }),
  integrations: module_({
    label: 'Integrations',
    description: 'A bot or the phone app reads and updates the conference with an access key.',
    requires: [],
    onByDefault: false,
  }),
  reminderDigests: module_({
    label: 'Reminder digests',
    description: 'Reviewers get one combined reminder for everything they still have to review.',
    requires: [],
    onByDefault: false,
  }),
} as const;

export type ConferenceModuleKey = keyof typeof CONFERENCE_MODULES;

export const CONFERENCE_MODULE_KEYS = Object.keys(CONFERENCE_MODULES) as ConferenceModuleKey[];

export const conferenceModuleKeySchema = z.enum(
  CONFERENCE_MODULE_KEYS as [ConferenceModuleKey, ...ConferenceModuleKey[]],
);

export function isConferenceModuleKey(key: string): key is ConferenceModuleKey {
  return Object.prototype.hasOwnProperty.call(CONFERENCE_MODULES, key);
}

/** The modules a conference created today starts with. */
export const DEFAULT_CONFERENCE_MODULES: ConferenceModuleKey[] = CONFERENCE_MODULE_KEYS.filter(
  (key) => CONFERENCE_MODULES[key].onByDefault,
);

/**
 * What conferences that existed before modules were given: everything they
 * could already do. Bidding and conflict declaration were switched off in code
 * for everyone, so they stay off. It is also the database column default, so
 * test fixtures and code merged from `main` keep the behaviour they were
 * written for. See docs/redesign/CUTOVER.md.
 */
export const LEGACY_CONFERENCE_MODULES: ConferenceModuleKey[] = [
  'authorResponse',
  'revisions',
  'finalVersions',
  'registration',
  'studentRate',
  'multipleTracks',
  'outreach',
  'integrations',
  'reminderDigests',
];

/** True when the stored list has the module. Unknown entries are ignored. */
export function isModuleOn(stored: readonly string[] | null | undefined, key: ConferenceModuleKey) {
  return Array.isArray(stored) && stored.includes(key);
}

export type ConferenceModuleStates = Record<ConferenceModuleKey, boolean>;

export function moduleStates(stored: readonly string[] | null | undefined): ConferenceModuleStates {
  const states = {} as ConferenceModuleStates;
  for (const key of CONFERENCE_MODULE_KEYS) states[key] = isModuleOn(stored, key);
  return states;
}

export const conferenceModuleStatesSchema = z.object(
  Object.fromEntries(CONFERENCE_MODULE_KEYS.map((key) => [key, z.boolean()])) as Record<
    ConferenceModuleKey,
    z.ZodBoolean
  >,
);

/** A change to modules: true switches one on, false off, absent leaves it. */
export const conferenceModulesPatchSchema = z
  .object(
    Object.fromEntries(
      CONFERENCE_MODULE_KEYS.map((key) => [key, z.boolean().optional()]),
    ) as Record<ConferenceModuleKey, z.ZodOptional<z.ZodBoolean>>,
  )
  .strict();

export type ConferenceModulesPatch = z.infer<typeof conferenceModulesPatchSchema>;

export type ModuleChange = { key: ConferenceModuleKey; on: boolean };

/**
 * Applies a change to the stored list.
 *
 * Returns the new list in registry order, what changed, and any reason the
 * result is not allowed: a module that is on while one it requires is off.
 */
export function applyConferenceModulesPatch(
  stored: readonly string[] | null | undefined,
  patch: ConferenceModulesPatch,
): { modules: ConferenceModuleKey[]; changes: ModuleChange[]; problems: string[] } {
  const before = moduleStates(stored);
  const after = { ...before };
  for (const key of CONFERENCE_MODULE_KEYS) {
    const value = patch[key];
    if (value !== undefined) after[key] = value;
  }

  const problems: string[] = [];
  for (const key of CONFERENCE_MODULE_KEYS) {
    if (!after[key]) continue;
    for (const needed of CONFERENCE_MODULES[key].requires) {
      if (isConferenceModuleKey(needed) && !after[needed]) {
        problems.push(
          `${CONFERENCE_MODULES[key].label} needs ${CONFERENCE_MODULES[needed].label} to be on`,
        );
      }
    }
  }

  return {
    modules: CONFERENCE_MODULE_KEYS.filter((key) => after[key]),
    changes: CONFERENCE_MODULE_KEYS.filter((key) => before[key] !== after[key]).map((key) => ({
      key,
      on: after[key],
    })),
    problems,
  };
}
