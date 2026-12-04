import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * How much database work one request did. Durations and counts only: no query
 * text and no parameters are ever kept here.
 */
export interface RequestMetrics {
  /** Transactions opened through withTenantContext. */
  transactions: number;
  /** Time spent waiting for a connection and for the transaction to begin, in ms. */
  waitMs: number;
  /** Time spent inside transactions, from begin to commit, in ms. */
  dbMs: number;
}

const storage = new AsyncLocalStorage<RequestMetrics>();

/** Runs `fn` with a fresh set of metrics that everything it awaits reports to. */
export function runWithRequestMetrics<T>(fn: (metrics: RequestMetrics) => T): T {
  const metrics: RequestMetrics = { transactions: 0, waitMs: 0, dbMs: 0 };
  return storage.run(metrics, () => fn(metrics));
}

/** The metrics of the request being handled, or undefined outside one (jobs, scripts, tests). */
export function currentRequestMetrics(): RequestMetrics | undefined {
  return storage.getStore();
}
