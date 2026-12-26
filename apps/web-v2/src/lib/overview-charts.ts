import type { ChartColumn } from '@/components';

const DAY = 24 * 60 * 60 * 1000;
/** More days than this are shown as weeks, so the columns stay wide enough to see. */
const MOST_DAYS = 45;

function dayLabel(time: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(time));
}

/**
 * Columns for papers submitted over time, from the server's count per day
 * (dates as YYYY-MM-DD). Days with nothing are filled in, so the gaps show; a
 * long stretch is added up by week.
 */
export function submissionColumns(byDay: ReadonlyArray<{ date: string; count: number }>): {
  columns: ChartColumn[];
  by: 'day' | 'week';
} {
  const counts = new Map<number, number>();
  for (const day of byDay) {
    const time = Date.parse(`${day.date.slice(0, 10)}T00:00:00Z`);
    if (Number.isFinite(time)) counts.set(time, (counts.get(time) ?? 0) + day.count);
  }
  if (counts.size === 0) return { columns: [], by: 'day' };
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  const days: Array<{ time: number; count: number }> = [];
  for (let time = first; time <= last; time += DAY)
    days.push({ time, count: counts.get(time) ?? 0 });

  if (days.length <= MOST_DAYS) {
    return {
      columns: days.map((day) => ({ label: dayLabel(day.time), count: day.count })),
      by: 'day',
    };
  }
  const columns: ChartColumn[] = [];
  for (let start = 0; start < days.length; start += 7) {
    const week = days.slice(start, start + 7);
    columns.push({
      label: `week of ${dayLabel(week[0]!.time)}`,
      count: week.reduce((sum, day) => sum + day.count, 0),
    });
  }
  return { columns, by: 'week' };
}

/** A share as a whole percentage, or a dash when there is nothing to divide by. */
export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–';
}
