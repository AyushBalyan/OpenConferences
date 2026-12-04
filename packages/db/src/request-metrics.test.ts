import { describe, expect, it } from 'vitest';
import { currentRequestMetrics, runWithRequestMetrics } from './request-metrics.js';

describe('request metrics', () => {
  it('has nothing outside a request', () => {
    expect(currentRequestMetrics()).toBeUndefined();
  });

  it('gives everything awaited inside a request the same metrics', async () => {
    const seen = await runWithRequestMetrics(async (metrics) => {
      await Promise.resolve();
      currentRequestMetrics()!.transactions += 1;
      await new Promise((resolve) => setTimeout(resolve, 1));
      currentRequestMetrics()!.dbMs += 2;
      return metrics;
    });
    expect(seen).toEqual({ transactions: 1, waitMs: 0, dbMs: 2 });
  });

  it('keeps two requests apart', async () => {
    const [first, second] = await Promise.all([
      runWithRequestMetrics(async (metrics) => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        currentRequestMetrics()!.transactions += 1;
        return metrics;
      }),
      runWithRequestMetrics(async (metrics) => {
        currentRequestMetrics()!.transactions += 5;
        return metrics;
      }),
    ]);
    expect(first.transactions).toBe(1);
    expect(second.transactions).toBe(5);
  });
});
