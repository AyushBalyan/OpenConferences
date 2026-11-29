import { describe, expect, it } from 'vitest';
import { legacyLocalPriceProblem, localPriceOf, reportingPairOf } from './fee-local-price.js';

describe('local price', () => {
  it('is whatever country and currency the fee schedule names', () => {
    const schedule = {
      currency: 'EUR',
      localPrice: { country: 'PL', currency: 'PLN', rate: 4.3 },
    };

    expect(localPriceOf(schedule)).toEqual({ country: 'PL', currency: 'PLN', rate: 4.3 });
    expect(reportingPairOf(schedule)).toEqual({ base: 'EUR', local: 'PLN', rate: 4.3 });
  });

  it('is absent when the schedule has none', () => {
    expect(localPriceOf({ currency: 'EUR' })).toBeNull();
    expect(localPriceOf(null)).toBeNull();
    expect(legacyLocalPriceProblem({ currency: 'EUR' }, null)).toBeNull();
  });

  it('ignores a local price in the conference currency, or with a rate that makes no sense', () => {
    const same = { country: 'DE', currency: 'EUR', rate: 1 };
    expect(localPriceOf({ currency: 'EUR', localPrice: same })).toBeNull();
    for (const rate of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const localPrice = { country: 'PL', currency: 'PLN', rate };
      expect(localPriceOf({ currency: 'EUR', localPrice })).toBeNull();
    }
  });

  it('prefers the general form over the older number', () => {
    const schedule = {
      currency: 'USD',
      domesticInrPerUsd: 95,
      localPrice: { country: 'BR', currency: 'BRL', rate: 5 },
    };

    expect(localPriceOf(schedule)?.currency).toBe('BRL');
  });

  it('still reads the older number', () => {
    expect(localPriceOf({ currency: 'USD', domesticInrPerUsd: 95 })).toEqual({
      country: 'IN',
      currency: 'INR',
      rate: 95,
    });
    expect(localPriceOf({ currency: 'USD', domesticInrPerUsd: 1001 })).toBeNull();
  });
});
