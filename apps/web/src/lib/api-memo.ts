import { tsRestFetchApi, type ApiFetcher } from '@ts-rest/core';

/**
 * Remembers the answers to a short list of read requests for a few seconds, so
 * going back to a tab does not fetch everything again.
 *
 * What makes this safe:
 * - Only the routes listed below are remembered. Everything else is always fetched.
 * - Any save made through the API client forgets everything, so your own change shows at once.
 * - Signing in or out, and any "not signed in" answer, forgets everything.
 * - Only successful answers are kept, and every caller gets its own copy.
 *
 * What it costs: another person's change to one of these lists can take up to
 * MEMO_LIFETIME_MS to appear in a tab that is already open.
 */
export const MEMO_LIFETIME_MS = 30_000;

/** Never more than this many answers are held; the oldest is dropped first. */
const MAX_ENTRIES = 200;

/**
 * Route templates, as written in the API contract, whose answers may be reused.
 *
 * Deliberately absent: the session, a single paper (its file scan is polled),
 * registrations and payments, student proof, the inbox and its unread count,
 * email logs (polled while an email is queued), download links, and reviews.
 */
export const REMEMBERED_ROUTES: ReadonlySet<string> = new Set([
  '/conferences',
  '/conferences/:id',
  '/conferences/:id/tracks',
  '/conferences/:id/members',
  '/conferences/:id/notification-templates',
  '/conferences/:conferenceId/papers',
  '/conferences/:conferenceId/paper-summaries',
  '/conferences/:conferenceId/rounds',
  '/conferences/:conferenceId/decisions',
  '/conferences/:conferenceId/bids',
  '/conferences/:conferenceId/review-progress',
  '/conferences/:conferenceId/review-coordination',
  '/conferences/:conferenceId/review-coordination/summary',
  '/conferences/:conferenceId/analytics/overview',
]);

type Answer = Awaited<ReturnType<ApiFetcher>>;

type Options = {
  fetcher?: ApiFetcher;
  lifetimeMs?: number;
  now?: () => number;
  routes?: ReadonlySet<string>;
};

export function createApiMemo({
  fetcher = tsRestFetchApi,
  lifetimeMs = MEMO_LIFETIME_MS,
  now = Date.now,
  routes = REMEMBERED_ROUTES,
}: Options = {}) {
  // Raised on every clear. A request that began under an older number is never kept.
  let generation = 0;
  const kept = new Map<string, { at: number; answer: Answer }>();
  const inFlight = new Map<string, Promise<Answer>>();

  const clear = () => {
    generation += 1;
    kept.clear();
    inFlight.clear();
  };

  // Each caller gets its own copy, so a screen that changes what it was given
  // cannot change what the next screen is given.
  const copy = (answer: Answer): Answer => ({ ...answer, body: structuredClone(answer.body) });

  const keep = (key: string, answer: Answer) => {
    const time = now();
    for (const [other, entry] of kept) if (time - entry.at >= lifetimeMs) kept.delete(other);
    while (kept.size >= MAX_ENTRIES) {
      const oldest = kept.keys().next().value;
      if (oldest === undefined) break;
      kept.delete(oldest);
    }
    kept.set(key, { at: time, answer });
  };

  const api: ApiFetcher = async (args) => {
    if (args.method !== 'GET') {
      // Forgotten before the save, so a read that overlaps it is not kept, and
      // again after it, so nothing read while it ran survives.
      clear();
      try {
        return await fetcher(args);
      } finally {
        clear();
      }
    }

    if (!routes.has(args.route.path)) {
      const answer = await fetcher(args);
      if (answer.status === 401) clear();
      return answer;
    }

    // The full address, query included.
    const key = args.path;
    const entry = kept.get(key);
    if (entry && now() - entry.at < lifetimeMs) return copy(entry.answer);

    let pending = inFlight.get(key);
    if (!pending) {
      const startedIn = generation;
      // The caller's abort signal is left out: the request is shared, and one
      // screen going away must not fail the others waiting on it.
      const fetchOptions = { ...args.fetchOptions };
      delete fetchOptions.signal;
      const request = fetcher({ ...args, fetchOptions }).then((answer) => {
        if (answer.status === 401) clear();
        else if (answer.status === 200 && generation === startedIn) keep(key, answer);
        return answer;
      });
      pending = request;
      inFlight.set(key, request);
      const forget = () => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      };
      request.then(forget, forget);
    }
    return copy(await pending);
  };

  return { api, clear };
}

const shared = createApiMemo();

/** The fetch layer the API client uses. */
export const memoApi = shared.api;

/** Forgets every remembered answer. Called when the signed-in person changes. */
export const clearApiMemo = shared.clear;
