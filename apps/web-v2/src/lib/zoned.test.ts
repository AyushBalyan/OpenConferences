import { describe, expect, it } from 'vitest';
import { fromLocalInput, toLocalInput, workingZone } from './zoned';

describe('dates typed in the conference time zone', () => {
  it('shows a moment as a clock in that zone reads it', () => {
    expect(toLocalInput('2026-12-24T18:30:00.000Z', 'UTC')).toBe('2026-12-24T18:30');
    expect(toLocalInput('2026-12-24T18:30:00.000Z', 'Asia/Kolkata')).toBe('2026-12-25T00:00');
    expect(toLocalInput('2026-07-01T10:00:00.000Z', 'Europe/Amsterdam')).toBe('2026-07-01T12:00');
    expect(toLocalInput(null, 'UTC')).toBe('');
  });

  it('reads the text back as the same moment, in summer and in winter', () => {
    expect(fromLocalInput('2026-12-25T00:00', 'Asia/Kolkata')).toBe('2026-12-24T18:30:00.000Z');
    expect(fromLocalInput('2026-07-01T12:00', 'Europe/Amsterdam')).toBe('2026-07-01T10:00:00.000Z');
    expect(fromLocalInput('2026-01-15T12:00', 'Europe/Amsterdam')).toBe('2026-01-15T11:00:00.000Z');
    expect(fromLocalInput('2026-11-01T23:59', 'America/New_York')).toBe('2026-11-02T04:59:00.000Z');
    expect(fromLocalInput('', 'UTC')).toBeNull();
  });

  it('falls back to UTC for no zone or an unknown one', () => {
    expect(workingZone(null)).toBe('UTC');
    expect(workingZone('Not/AZone')).toBe('UTC');
    expect(workingZone('Asia/Kolkata')).toBe('Asia/Kolkata');
  });
});
