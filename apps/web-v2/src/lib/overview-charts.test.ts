import { describe, expect, it } from 'vitest';
import { percent, submissionColumns } from './overview-charts';

describe('submissionColumns', () => {
  it('has nothing to show without submissions', () => {
    expect(submissionColumns([])).toEqual({ columns: [], by: 'day' });
  });

  it('fills in the days on which nothing came in', () => {
    const { columns, by } = submissionColumns([
      { date: '2026-11-01', count: 2 },
      { date: '2026-11-04', count: 5 },
    ]);
    expect(by).toBe('day');
    expect(columns).toEqual([
      { label: '1 Nov', count: 2 },
      { label: '2 Nov', count: 0 },
      { label: '3 Nov', count: 0 },
      { label: '4 Nov', count: 5 },
    ]);
  });

  it('adds a long stretch up by week', () => {
    const { columns, by } = submissionColumns([
      { date: '2026-09-01', count: 1 },
      { date: '2026-09-03', count: 2 },
      { date: '2026-11-30', count: 4 },
    ]);
    expect(by).toBe('week');
    expect(columns[0]).toEqual({ label: 'week of 1 Sept', count: 3 });
    expect(columns.reduce((sum, column) => sum + column.count, 0)).toBe(7);
  });
});

describe('percent', () => {
  it('rounds to a whole percentage', () => {
    expect(percent(1, 3)).toBe('33%');
  });
  it('has no answer when there is nothing to divide by', () => {
    expect(percent(0, 0)).toBe('–');
  });
});
