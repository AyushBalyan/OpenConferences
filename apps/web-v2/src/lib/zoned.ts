/**
 * Dates an organiser types are in the conference's time zone, whatever zone
 * their own computer is in. These turn a moment into the text of a
 * date-and-time field for that zone, and back.
 */

function partsIn(date: Date, timeZone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const read: Record<string, number> = {};
  for (const part of parts) if (part.type !== 'literal') read[part.type] = Number(part.value);
  return read;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** The zone to work in: the conference's, or UTC when it has none or an unknown one. */
export function workingZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** "2026-12-24T18:30" for a moment, as a clock in the zone shows it. Empty for no date. */
export function toLocalInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const at = partsIn(date, timeZone);
  return `${pad(at.year!, 4)}-${pad(at.month!)}-${pad(at.day!)}T${pad(at.hour!)}:${pad(at.minute!)}`;
}

/** The moment a clock in the zone shows this date and time. Null for empty or unreadable text. */
export function fromLocalInput(text: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(text);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  // Start from the same clock reading in UTC, then correct by the zone's offset
  // at that moment. Twice, because the offset can differ across a clock change.
  let guess = wanted;
  for (let turn = 0; turn < 2; turn += 1) {
    const at = partsIn(new Date(guess), timeZone);
    const shown = Date.UTC(at.year!, at.month! - 1, at.day!, at.hour!, at.minute!);
    guess += wanted - shown;
  }
  return new Date(guess).toISOString();
}
