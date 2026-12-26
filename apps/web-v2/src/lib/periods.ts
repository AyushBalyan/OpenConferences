export type Unit = 'Days' | 'Weeks' | 'Months';
export type DailyCount = { date: string; count: number };
export type Period = { start: number; count: number; total: number; days: DailyCount[] };
const DAY = 86400000;

// The analytics API groups creation timestamps into UTC calendar dates.
function startOf(time: number, unit: Unit) {
  const date = new Date(time);
  if (unit === 'Months') return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  if (unit === 'Weeks') return time - ((date.getUTCDay() + 6) % 7) * DAY;
  return time;
}
function next(time: number, unit: Unit) {
  const date = new Date(time);
  return unit === 'Months'
    ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
    : time + DAY * (unit === 'Weeks' ? 7 : 1);
}

export function periods(input: readonly DailyCount[], unit: Unit): Period[] {
  const dates = new Map<number, number>();
  for (const item of input) {
    const time = Date.parse(item.date.slice(0, 10) + 'T00:00:00Z');
    if (Number.isFinite(time)) dates.set(time, (dates.get(time) ?? 0) + item.count);
  }
  const ordered = [...dates.keys()].sort((a, b) => a - b);
  if (!ordered.length) return [];
  const rows: Period[] = [];
  let total = 0;
  for (const time of ordered) {
    const start = startOf(time, unit);
    let row = rows.at(-1);
    if (!row || row.start !== start) {
      for (
        let cursor = row ? next(row.start, unit) : start;
        cursor <= start;
        cursor = next(cursor, unit)
      ) {
        row = { start: cursor, count: 0, total, days: [] };
        rows.push(row);
      }
    }
    const count = dates.get(time)!;
    total += count;
    if (row) {
      row.count += count;
      row.total = total;
      row.days.push({ date: new Date(time).toISOString().slice(0, 10), count });
    }
  }
  return rows;
}

export function defaultUnit(input: readonly DailyCount[]): Unit {
  const weeks = periods(input, 'Weeks');
  if (weeks.length > 16) return 'Months';
  return weeks.length > 3 ? 'Weeks' : 'Days';
}

// Horizontal tangents at plateaus avoid a curve rising above a recorded count.
export function trendPath(points: readonly { x: number; y: number }[]) {
  return points
    .map(({ x, y }, i) => {
      const prev = points[i - 1];
      if (!prev) return 'M' + x + ' ' + y;
      const dx = (x - prev.x) / 3;
      const slope = (n: number) => {
        const a = points[n - 1] ?? points[n]!;
        const b = points[n + 1] ?? points[n]!;
        return Math.min(
          (a.y - points[n]!.y) / (points[n]!.x - a.x || 1),
          (points[n]!.y - b.y) / (b.x - points[n]!.x || 1),
        );
      };
      return (
        'C' + [prev.x + dx, prev.y - dx * slope(i - 1), x - dx, y + dx * slope(i), x, y].join(' ')
      );
    })
    .join(' ');
}
