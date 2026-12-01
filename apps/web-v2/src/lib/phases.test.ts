import { describe, expect, it } from 'vitest';
import { phaseStates } from './phases';

const NOW = new Date('2026-12-01T12:00:00Z');
const phase = (kind: string, opensAt: string | null, closesAt: string | null) => ({
  kind,
  opensAt,
  closesAt,
});

describe('where a conference is', () => {
  it('marks closed phases done, the open one now, and the rest later', () => {
    expect(
      phaseStates(
        [
          phase('SUBMISSION', '2026-10-01T00:00:00Z', '2026-11-10T00:00:00Z'),
          phase('REVIEW', null, '2026-12-10T00:00:00Z'),
          phase('DECISION', null, '2026-12-20T00:00:00Z'),
          phase('FINAL_VERSION', null, '2027-01-10T00:00:00Z'),
        ],
        NOW,
      ),
    ).toEqual(['done', 'now', 'later', 'later']);
  });

  it('lets two phases be open at once when both have started', () => {
    expect(
      phaseStates(
        [
          phase('REVIEW', '2026-11-01T00:00:00Z', '2026-12-10T00:00:00Z'),
          phase('REGISTRATION', '2026-11-20T00:00:00Z', '2026-12-30T00:00:00Z'),
        ],
        NOW,
      ),
    ).toEqual(['now', 'now']);
  });

  it('keeps a phase that has not opened yet as later', () => {
    expect(
      phaseStates([phase('SUBMISSION', '2026-12-05T00:00:00Z', '2026-12-30T00:00:00Z')], NOW),
    ).toEqual(['later']);
  });
});
