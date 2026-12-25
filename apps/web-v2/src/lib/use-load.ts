'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiProblem, problemText } from './browser-api';
import { forgetEverything, currentGeneration, recall, remember, sameData } from './remembered';

export type Loaded<T> =
  | { state: 'loading'; data: null; problem: null }
  | { state: 'failed'; data: null; problem: string; statusCode?: number }
  | { state: 'ready'; data: T; problem: null };

export interface LoadOptions {
  /** The sentence to show when the load fails. */
  fallback?: string;
  /**
   * A name for this load, unique in the app. With it, what the load returned
   * is remembered (see `remembered.ts`): the screen opens with it at once the
   * next time, and it is refreshed in the background once it is 30 seconds
   * old. Leave it out for anything that must be asked for every time: the
   * session, money, and whatever is polled.
   */
  remember?: string;
}

const DEFAULT_FALLBACK = "We couldn't load this. Check your connection and try again.";

/**
 * Loads something for a screen and says where it stands: loading, failed
 * with a sentence to show, or ready. `reload` asks again and keeps showing
 * what is there until the new answer arrives.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  deps: ReadonlyArray<unknown>,
  options: string | LoadOptions = {},
): Loaded<T> & { reload: () => void } {
  const { fallback = DEFAULT_FALLBACK, remember: name } =
    typeof options === 'string' ? { fallback: options } : options;
  // The caller lists what the load depends on; a change in any of them loads again.
  const key = JSON.stringify(deps);
  const memoryKey = name ? `${name}:${key}` : null;

  const [result, setResult] = useState<Loaded<T>>(() => {
    const known = memoryKey ? recall<T>(memoryKey) : null;
    return known
      ? { state: 'ready', data: known.data, problem: null }
      : { state: 'loading', data: null, problem: null };
  });
  const [turn, setTurn] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  // The turn the last request was made for, so that only `reload` forces a new one.
  const asked = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    const forced = turn !== asked.current && asked.current !== -1;
    asked.current = turn;

    const known = memoryKey ? recall<T>(memoryKey) : null;
    if (known) {
      setResult((current) =>
        current.state === 'ready' && current.data === known.data
          ? current
          : { state: 'ready', data: known.data, problem: null },
      );
      // Recent enough: nothing is asked for, unless the screen asked to reload.
      if (known.fresh && !forced) return;
    }

    const startedIn = currentGeneration();
    latest
      .current()
      .then((data) => {
        if (memoryKey) remember(memoryKey, data, startedIn);
        if (cancelled) return;
        setResult((current) =>
          current.state === 'ready' && sameData(current.data, data)
            ? current
            : { state: 'ready', data, problem: null },
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Keep cached content through temporary outages, but drop it on loss of access.
        const lostAccess =
          error instanceof ApiProblem && (error.status === 401 || error.status === 403);
        if (lostAccess && memoryKey) forgetEverything();
        setResult((current) =>
          known && current.state === 'ready' && !lostAccess
            ? current
            : {
                state: 'failed',
                data: null,
                problem: problemText(error, fallback),
                ...(error instanceof ApiProblem ? { statusCode: error.status } : {}),
              },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [key, memoryKey, turn, fallback]);

  const reload = useCallback(() => {
    setResult((current) =>
      current.state === 'failed' ? { state: 'loading', data: null, problem: null } : current,
    );
    setTurn((value) => value + 1);
  }, []);
  return { ...result, reload };
}
