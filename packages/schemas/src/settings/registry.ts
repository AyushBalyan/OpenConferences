import { z } from 'zod';
import {
  appearanceThemeSchema,
  brandColourSchema,
  DEFAULT_APPEARANCE_THEME,
} from '../appearance.js';
import { conferenceModuleStatesSchema, conferenceModulesPatchSchema } from '../modules.js';

/**
 * The settings registry: every value that changes how a conference behaves,
 * defined once with its schema and its default.
 *
 * A conference stores only the settings it has changed. Everything else comes
 * from the default here, so a conference with nothing changed works, and the
 * API, the worker and both web apps all agree on what "nothing changed" means.
 *
 * Adding a setting: add an entry below, read it through
 * `resolveConferenceSettings` or `loadConferenceRuntime`, and if existing
 * conferences behave differently from the new default today, write their
 * current behaviour into them in the same migration.
 */

type SettingDefinition<S extends z.ZodTypeAny> = {
  schema: S;
  default: z.infer<S>;
  /** One plain sentence an organiser can read. */
  description: string;
  /** Set when the setting only matters while that module is switched on. */
  module?: string;
};

function setting<S extends z.ZodTypeAny>(definition: SettingDefinition<S>): SettingDefinition<S> {
  return definition;
}

/** The largest manuscript the platform accepts, whatever a conference sets. */
export const MANUSCRIPT_MEGABYTES_LIMIT = 50;

export const CONFERENCE_SETTINGS = {
  'review.assignmentWindowDays': setting({
    schema: z.number().int().min(1).max(90),
    default: 7,
    description: 'Days a reviewer has to finish a review after being assigned.',
  }),
  'review.minimumReviews': setting({
    schema: z.number().int().min(1).max(20),
    default: 1,
    description: 'Reviews a paper needs before a decision can be recorded.',
  }),
  'submission.maxPapersPerCorrespondingAuthor': setting({
    schema: z.number().int().min(1).max(1000).nullable(),
    default: null,
    description: 'Papers one corresponding author may have at once. Empty means no limit.',
  }),
  'submission.manuscriptMaxMegabytes': setting({
    schema: z.number().int().min(1).max(MANUSCRIPT_MEGABYTES_LIMIT),
    default: MANUSCRIPT_MEGABYTES_LIMIT,
    description: 'Largest manuscript file an author may upload, in megabytes.',
  }),
  'reminders.leadDays': setting({
    schema: z.number().int().min(1).max(30),
    default: 3,
    description: 'Days before a deadline that a reminder email is sent.',
  }),
  'registration.graceDays': setting({
    schema: z.number().int().min(0).max(90),
    default: 7,
    description: 'Extra days to pay the difference after a student rate is refused.',
    module: 'registration',
  }),
  'registration.withdrawUnpaidPapers': setting({
    schema: z.boolean(),
    default: false,
    description:
      'Withdraw an accepted paper when its registration is not paid by the deadline. When off, the paper is only flagged.',
    module: 'registration',
  }),
  'appearance.theme': setting({
    schema: appearanceThemeSchema,
    default: DEFAULT_APPEARANCE_THEME,
    description: 'The visual style and theme people see inside the conference.',
  }),
  'appearance.brandColour': setting({
    schema: brandColourSchema.nullable(),
    default: null,
    description:
      "The conference's own colour, which replaces the theme's accent. Empty means the theme's accent.",
  }),
} as const;

export type ConferenceSettingKey = keyof typeof CONFERENCE_SETTINGS;

/** Every setting with a value: the stored one, or the default. */
export type ConferenceSettings = {
  [K in ConferenceSettingKey]: z.infer<(typeof CONFERENCE_SETTINGS)[K]['schema']>;
};

export const CONFERENCE_SETTING_KEYS = Object.keys(CONFERENCE_SETTINGS) as ConferenceSettingKey[];

export function isConferenceSettingKey(key: string): key is ConferenceSettingKey {
  return Object.prototype.hasOwnProperty.call(CONFERENCE_SETTINGS, key);
}

export function conferenceSettingDefaults(): ConferenceSettings {
  const defaults: Record<string, unknown> = {};
  for (const key of CONFERENCE_SETTING_KEYS) defaults[key] = CONFERENCE_SETTINGS[key].default;
  return defaults as ConferenceSettings;
}

export type ResolvedConferenceSettings = {
  settings: ConferenceSettings;
  /** Keys this conference has changed from the default. */
  overridden: ConferenceSettingKey[];
  /** Stored keys that were ignored: unknown, or holding a value that fails its schema. */
  ignored: string[];
};

/**
 * Turns what a conference has stored into a complete set of settings.
 *
 * It never throws. A stored value that is unknown or no longer valid is left
 * out and reported in `ignored`, and the default is used in its place, so bad
 * data cannot take a conference down.
 */
export function resolveConferenceSettings(stored: unknown): ResolvedConferenceSettings {
  const settings: Record<string, unknown> = conferenceSettingDefaults();
  const overridden: ConferenceSettingKey[] = [];
  const ignored: string[] = [];

  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
      if (!isConferenceSettingKey(key)) {
        ignored.push(key);
        continue;
      }
      const parsed = CONFERENCE_SETTINGS[key].schema.safeParse(value);
      if (!parsed.success) {
        ignored.push(key);
        continue;
      }
      settings[key] = parsed.data;
      overridden.push(key);
    }
  }

  return { settings: settings as ConferenceSettings, overridden, ignored };
}

/**
 * A change to settings: each key is a new value, or `null` to go back to the
 * default. Keys that are not sent stay as they are. Unknown keys are refused.
 */
export const conferenceSettingsPatchSchema = z
  .object(
    Object.fromEntries(
      CONFERENCE_SETTING_KEYS.map((key) => [
        key,
        CONFERENCE_SETTINGS[key].schema.nullable().optional(),
      ]),
    ) as {
      [K in ConferenceSettingKey]: z.ZodOptional<
        z.ZodNullable<(typeof CONFERENCE_SETTINGS)[K]['schema']>
      >;
    },
  )
  .strict();

export type ConferenceSettingsPatch = z.infer<typeof conferenceSettingsPatchSchema>;

export type SettingChange = { key: ConferenceSettingKey; from: unknown; to: unknown };

/**
 * Applies a change to what a conference has stored.
 *
 * Returns the new stored object, holding only values that differ from "not
 * set", and the list of settings whose effective value changed, for the audit
 * log. Stored keys that are unknown or invalid are dropped on the way.
 */
export function applyConferenceSettingsPatch(
  stored: unknown,
  patch: ConferenceSettingsPatch,
): { stored: Record<string, unknown>; changes: SettingChange[] } {
  const before = resolveConferenceSettings(stored);
  const next: Record<string, unknown> = {};
  for (const key of before.overridden) next[key] = before.settings[key];

  for (const key of CONFERENCE_SETTING_KEYS) {
    const value = patch[key];
    if (value === undefined) continue;
    if (value === null) delete next[key];
    else next[key] = value;
  }

  const after = resolveConferenceSettings(next);
  const changes: SettingChange[] = [];
  for (const key of CONFERENCE_SETTING_KEYS) {
    if (before.settings[key] !== after.settings[key]) {
      changes.push({ key, from: before.settings[key], to: after.settings[key] });
    }
  }
  return { stored: next, changes };
}

/** What the configuration endpoints send and receive. */
export const conferenceSettingsSchema = z.object(
  Object.fromEntries(
    CONFERENCE_SETTING_KEYS.map((key) => [key, CONFERENCE_SETTINGS[key].schema]),
  ) as { [K in ConferenceSettingKey]: (typeof CONFERENCE_SETTINGS)[K]['schema'] },
);

export const conferenceConfigurationSchema = z.object({
  /** The conference version to send back with a change. */
  version: z.number().int(),
  settings: conferenceSettingsSchema,
  overridden: z.array(z.string()),
  /** Every module, on or off. */
  modules: conferenceModuleStatesSchema,
});

export type ConferenceConfigurationDto = z.infer<typeof conferenceConfigurationSchema>;

export const updateConferenceConfigurationSchema = z.object({
  /** The version the change was based on. A stale version is refused. */
  version: z.number().int().nonnegative(),
  settings: conferenceSettingsPatchSchema.optional(),
  /** Modules to switch: true on, false off. Modules that are not sent stay as they are. */
  modules: conferenceModulesPatchSchema.optional(),
});

export type UpdateConferenceConfigurationInput = z.infer<
  typeof updateConferenceConfigurationSchema
>;
