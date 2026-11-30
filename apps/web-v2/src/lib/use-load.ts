'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { problemText } from './browser-api';

export type Loaded<T> =
  | { state: 'loading'; data: null; problem: null }
  | { state: 'failed'; data: null; problem: string }
  | { state: 'ready'; data: T; problem: null };

/**
 * Loads something for a screen and says where it stands: loading, failed
 * with a sentence to show, or ready. `reload` asks again and keeps showing
 * what is there until the new answer arrives.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  deps: ReadonlyArray<unknown>,
  fallback = "We couldn't load this. Check your connection and try again.",
): Loaded<T> & { reload: () => void } {
  const [result, setResult] = useState<Loaded<T>>({ state: 'loading', data: null, problem: null });
  const [turn, setTurn] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  // The caller lists what the load depends on; a change in any of them loads again.
  const key = JSON.stringify(deps);

  useEffect(() => {
    let cancelled = false;
    latest
      .current()
      .then((data) => {
        if (!cancelled) setResult({ state: 'ready', data, problem: null });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setResult({ state: 'failed', data: null, problem: problemText(error, fallback) });
      });
    return () => {
      cancelled = true;
    };
  }, [key, turn, fallback]);

  const reload = useCallback(() => setTurn((value) => value + 1), []);
  return { ...result, reload };
}
