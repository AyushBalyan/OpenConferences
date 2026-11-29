import { describe, expect, it } from 'vitest';
import {
  CONFERENCE_SETTINGS,
  CONFERENCE_SETTING_KEYS,
  applyConferenceSettingsPatch,
  conferenceSettingDefaults,
  conferenceSettingsPatchSchema,
  resolveConferenceSettings,
} from './registry.js';

describe('settings registry', () => {
  it.each(CONFERENCE_SETTING_KEYS)('%s has a default that passes its own schema', (key) => {
    const definition = CONFERENCE_SETTINGS[key];
    expect(definition.schema.safeParse(definition.default).success).toBe(true);
    expect(definition.description.length).toBeGreaterThan(10);
  });

  it.each(CONFERENCE_SETTING_KEYS)(
    '%s can always be reset: a setting that allows "empty" has empty as its default',
    (key) => {
      const definition = CONFERENCE_SETTINGS[key];
      // A change sends null to mean "back to the default", so null can only
      // be a real value when it is also the default.
      if (definition.schema.safeParse(null).success) expect(definition.default).toBeNull();
    },
  );

  it('gives every setting its default when nothing is stored', () => {
    for (const stored of [undefined, null, {}, [], 'text', 7]) {
      const resolved = resolveConferenceSettings(stored);
      expect(resolved.settings).toEqual(conferenceSettingDefaults());
      expect(resolved.overridden).toEqual([]);
    }
  });

  it('uses a stored value and reports the key as changed', () => {
    const resolved = resolveConferenceSettings({ 'review.minimumReviews': 3 });
    expect(resolved.settings['review.minimumReviews']).toBe(3);
    expect(resolved.settings['reminders.leadDays']).toBe(3);
    expect(resolved.overridden).toEqual(['review.minimumReviews']);
    expect(resolved.ignored).toEqual([]);
  });

  it('falls back to the default for a stored value that is not valid, without throwing', () => {
    const resolved = resolveConferenceSettings({
      'review.minimumReviews': 'three',
      'reminders.leadDays': 0,
      'not.a.setting': true,
    });
    expect(resolved.settings).toEqual(conferenceSettingDefaults());
    expect(resolved.overridden).toEqual([]);
    expect(resolved.ignored.sort()).toEqual([
      'not.a.setting',
      'reminders.leadDays',
      'review.minimumReviews',
    ]);
  });

  describe('a change', () => {
    it('is refused when it names a setting that does not exist', () => {
      expect(conferenceSettingsPatchSchema.safeParse({ 'not.a.setting': 1 }).success).toBe(false);
    });

    it('is refused when a value is out of range', () => {
      expect(conferenceSettingsPatchSchema.safeParse({ 'reminders.leadDays': 0 }).success).toBe(
        false,
      );
    });

    it('sets only the keys it names and leaves the rest', () => {
      const first = applyConferenceSettingsPatch({}, { 'review.minimumReviews': 2 });
      expect(first.stored).toEqual({ 'review.minimumReviews': 2 });
      expect(first.changes).toEqual([{ key: 'review.minimumReviews', from: 1, to: 2 }]);

      const second = applyConferenceSettingsPatch(first.stored, { 'reminders.leadDays': 5 });
      expect(second.stored).toEqual({ 'review.minimumReviews': 2, 'reminders.leadDays': 5 });
      expect(second.changes).toEqual([{ key: 'reminders.leadDays', from: 3, to: 5 }]);
    });

    it('goes back to the default when a key is sent as null', () => {
      const result = applyConferenceSettingsPatch(
        { 'review.minimumReviews': 2, 'reminders.leadDays': 5 },
        { 'review.minimumReviews': null },
      );
      expect(result.stored).toEqual({ 'reminders.leadDays': 5 });
      expect(result.changes).toEqual([{ key: 'review.minimumReviews', from: 2, to: 1 }]);
    });

    it('reports no change when the value is already in effect', () => {
      const result = applyConferenceSettingsPatch({}, { 'review.minimumReviews': 1 });
      expect(result.changes).toEqual([]);
    });

    it('drops stored keys that are unknown or no longer valid', () => {
      const result = applyConferenceSettingsPatch(
        { 'not.a.setting': true, 'reminders.leadDays': 0, 'review.minimumReviews': 4 },
        { 'registration.graceDays': 10 },
      );
      expect(result.stored).toEqual({ 'review.minimumReviews': 4, 'registration.graceDays': 10 });
    });
  });
});
