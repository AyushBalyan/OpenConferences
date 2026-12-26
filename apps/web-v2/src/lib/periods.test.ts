import { describe, it, expect } from 'vitest';
import { periods, defaultUnit, trendPath } from './periods';

describe('submission activity', () => {
  const data = [
    { date: '2026-01-05', count: 3 },
    { date: '2025-12-28', count: 1 },
    { date: '2025-12-28', count: 2 },
  ];
  it('groups weeks from Monday and carries the running total across empty weeks', () => {
    const weeks = periods(data, 'Weeks');
    expect(
      weeks.map((p) => [new Date(p.start).toISOString().slice(0, 10), p.count, p.total]),
    ).toEqual([
      ['2025-12-22', 3, 3],
      ['2025-12-29', 0, 3],
      ['2026-01-05', 3, 6],
    ]);
  });
  it('uses calendar months and includes leap days', () => {
    const leap = [
      { date: '2024-02-28', count: 1 },
      { date: '2024-03-01', count: 2 },
    ];
    expect(periods(leap, 'Days').map((p) => p.count)).toEqual([1, 0, 2]);
    expect(periods(leap, 'Months').map((p) => p.total)).toEqual([1, 3]);
  });
  it('handles no series, one date and gaps spanning years', () => {
    expect(periods([], 'Days')).toEqual([]);
    expect(periods([{ date: 'unknown', count: 1 }], 'Days')).toEqual([]);
    expect(periods(data.slice(0, 1), 'Days')).toHaveLength(1);
    expect(defaultUnit([...data, { date: '2027-01-01', count: 1 }])).toBe('Months');
  });
  it('keeps flat periods flat and begins at the observed point', () => {
    expect(
      trendPath([
        { x: 1, y: 6 },
        { x: 4, y: 6 },
        { x: 7, y: 2 },
      ]),
    ).toBe('M1 6 C2 6 3 6 4 6 C5 6 6 2 7 2');
  });
});
