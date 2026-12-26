/**
 * What screens have already loaded, kept for the life of the browser tab so
 * that a screen seen before opens with its data at once.
 *
 * - Younger than FRESH_MS: shown, and not asked for again.
 * - Older than that: shown at once, and asked for again in the background.
 * - Older than KEEP_MS: forgotten.
 *
 * Everything is forgotten when the person saves anything, signs in or out, or
 * is found to be signed out, so their own changes never show an old screen and
 * nothing outlives the session it was loaded in. What another person changes
 * can take up to FRESH_MS to appear on a screen that was already loaded.
 */
export const FRESH_MS = 30_000;
export const KEEP_MS = 10 * 60_000;

/** Never more than this many loads are held; the oldest goes first. */
const MAX_ENTRIES = 300;

interface Entry {
  at: number;
  data: unknown;
}

const kept = new Map<string, Entry>();
// Raised whenever everything is forgotten. A load that began under an older
// number is not kept: it may have read what a save was about to change.
let generation = 0;

export function currentGeneration(): number {
  return generation;
}

/** What is remembered under this key, and whether it is recent enough not to ask again. */
export function recall<T>(key: string, now = Date.now()): { data: T; fresh: boolean } | null {
  const entry = kept.get(key);
  if (!entry) return null;
  const age = now - entry.at;
  if (age >= KEEP_MS) {
    kept.delete(key);
    return null;
  }
  return { data: entry.data as T, fresh: age < FRESH_MS };
}

/** Keeps what a load returned, unless everything was forgotten while it ran. */
export function remember(key: string, data: unknown, startedIn: number, now = Date.now()): void {
  if (startedIn !== generation) return;
  kept.delete(key);
  for (const [other, entry] of kept) if (now - entry.at >= KEEP_MS) kept.delete(other);
  while (kept.size >= MAX_ENTRIES) {
    const oldest = kept.keys().next().value;
    if (oldest === undefined) break;
    kept.delete(oldest);
  }
  kept.set(key, { at: now, data });
}

/** Forgets every screen's data. Called on any save and when the signed-in person changes. */
export function forgetEverything(): void {
  generation += 1;
  kept.clear();
}

/**
 * Whether two loads returned the same thing. When they did, a screen keeps the
 * object it already has, so a quiet refresh that found nothing new does not
 * redraw it or reset a form built from it.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
