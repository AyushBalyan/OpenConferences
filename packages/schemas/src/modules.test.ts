import { describe, expect, it } from 'vitest';
import {
  CONFERENCE_MODULES,
  CONFERENCE_MODULE_KEYS,
  DEFAULT_CONFERENCE_MODULES,
  LEGACY_CONFERENCE_MODULES,
  applyConferenceModulesPatch,
  conferenceModulesPatchSchema,
  isConferenceModuleKey,
  isModuleOn,
  moduleStates,
} from './modules.js';

describe('module registry', () => {
  it('has the eleven modules agreed in decision D14', () => {
    expect(CONFERENCE_MODULE_KEYS).toHaveLength(11);
  });

  it.each(CONFERENCE_MODULE_KEYS)('%s only requires modules that exist', (key) => {
    for (const needed of CONFERENCE_MODULES[key].requires) {
      expect(isConferenceModuleKey(needed)).toBe(true);
    }
  });

  it('starts a new conference with revisions and final versions only', () => {
    expect(DEFAULT_CONFERENCE_MODULES).toEqual(['revisions', 'finalVersions']);
  });

  it('keeps bidding and conflict declaration off for older conferences', () => {
    expect(LEGACY_CONFERENCE_MODULES).not.toContain('reviewerBidding');
    expect(LEGACY_CONFERENCE_MODULES).not.toContain('conflictDeclaration');
    expect(LEGACY_CONFERENCE_MODULES).toHaveLength(9);
  });

  it('treats anything not in the stored list as off, and ignores unknown entries', () => {
    expect(isModuleOn(['outreach', 'not-a-module'], 'outreach')).toBe(true);
    expect(isModuleOn(['outreach'], 'registration')).toBe(false);
    expect(isModuleOn(null, 'outreach')).toBe(false);
    expect(Object.values(moduleStates([])).every((on) => on === false)).toBe(true);
  });

  describe('a change', () => {
    it('is refused when it names a module that does not exist', () => {
      expect(conferenceModulesPatchSchema.safeParse({ teleportation: true }).success).toBe(false);
    });

    it('switches only the modules it names', () => {
      const result = applyConferenceModulesPatch(['revisions'], { outreach: true });
      expect(result.modules).toEqual(['revisions', 'outreach']);
      expect(result.changes).toEqual([{ key: 'outreach', on: true }]);
      expect(result.problems).toEqual([]);
    });

    it('reports no change when a module is already in that state', () => {
      expect(applyConferenceModulesPatch(['revisions'], { revisions: true }).changes).toEqual([]);
    });

    it('does not allow the student rate without registration', () => {
      const on = applyConferenceModulesPatch([], { studentRate: true });
      expect(on.problems).toEqual(['Student rate needs Registration and payment to be on']);

      const off = applyConferenceModulesPatch(['registration', 'studentRate'], {
        registration: false,
      });
      expect(off.problems).toHaveLength(1);

      const both = applyConferenceModulesPatch([], { registration: true, studentRate: true });
      expect(both.problems).toEqual([]);
    });

    it('drops unknown entries from the stored list', () => {
      expect(applyConferenceModulesPatch(['not-a-module', 'outreach'], {}).modules).toEqual([
        'outreach',
      ]);
    });
  });
});
