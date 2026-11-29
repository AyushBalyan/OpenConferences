import { describe, expect, it } from 'vitest';
import { CONFERENCE_MODULES } from './modules.js';
import {
  CONFERENCE_PHASES,
  CONFERENCE_PHASE_KINDS,
  isPhaseAvailable,
  orderedPhases,
  setConferencePhasesSchema,
} from './phases.js';

describe('the phase registry', () => {
  it('names only modules that exist', () => {
    for (const kind of CONFERENCE_PHASE_KINDS) {
      const owner = CONFERENCE_PHASES[kind].module;
      if (owner) expect(Object.keys(CONFERENCE_MODULES)).toContain(owner);
    }
  });

  it('has a phase only while its module is on', () => {
    expect(isPhaseAvailable([], 'SUBMISSION')).toBe(true);
    expect(isPhaseAvailable([], 'BIDDING')).toBe(false);
    expect(isPhaseAvailable(['reviewerBidding'], 'BIDDING')).toBe(true);
    expect(isPhaseAvailable(['registration'], 'EARLY_PRICE')).toBe(true);
  });

  it('returns stored rows in the order the phases happen, and skips unknown kinds', () => {
    const closesAt = new Date('2027-03-01T00:00:00.000Z');
    const rows = [
      { kind: 'DECISION', opensAt: null, closesAt },
      { kind: 'BANQUET', opensAt: null, closesAt },
      { kind: 'SUBMISSION', opensAt: new Date('2027-01-01T00:00:00.000Z'), closesAt },
    ];

    expect(orderedPhases(rows)).toEqual([
      {
        kind: 'SUBMISSION',
        opensAt: '2027-01-01T00:00:00.000Z',
        closesAt: '2027-03-01T00:00:00.000Z',
      },
      { kind: 'DECISION', opensAt: null, closesAt: '2027-03-01T00:00:00.000Z' },
    ]);
  });

  it('refuses a change that names a phase twice or names none', () => {
    const closesAt = '2027-03-01T00:00:00.000Z';
    const twice = { version: 0, phases: [{ kind: 'REVIEW', closesAt }, { kind: 'REVIEW' }] };

    expect(setConferencePhasesSchema.safeParse(twice).success).toBe(false);
    expect(setConferencePhasesSchema.safeParse({ version: 0, phases: [] }).success).toBe(false);
    expect(
      setConferencePhasesSchema.safeParse({ version: 0, phases: [{ kind: 'REVIEW', closesAt }] })
        .success,
    ).toBe(true);
  });
});
