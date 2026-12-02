import { describe, expect, it } from 'vitest';
import { earlyRateHasEnded, quoteRegistration } from './fee-resolver';

// A fee table shaped like a live conference's, in minor units.
const CONFERENCE_2026_FEES = {
  currency: 'USD',
  earlyBirdEndsAt: '2026-11-19T18:30:00.000Z',
  additionalPaperMinor: 5000,
  matrix: {
    REGULAR: { EARLY: 12500, REGULAR: 15000 },
    STUDENT: { EARLY: 7500, REGULAR: 10000 },
  },
} as const;

const early = new Date('2026-11-19T18:29:59.999Z');
const regular = new Date('2026-11-19T18:30:00.000Z');

describe('Conference registration pricing', () => {
  it.each([
    ['REGULAR', early, 12500],
    ['STUDENT', early, 7500],
    ['REGULAR', regular, 15000],
    ['STUDENT', regular, 10000],
  ] as const)('prices %s at %s as %i USD cents', (audience, now, amount) => {
    expect(quoteRegistration(CONFERENCE_2026_FEES, audience, 'US', false, now)).toMatchObject({
      amountMinor: amount,
      currency: 'USD',
      isAdditionalPaper: false,
    });
  });

  it('keeps the early rate for a paper whose own cut-off is later than the conference one', () => {
    const after = new Date('2026-11-25T00:00:00.000Z');
    const quote = (extendedUntil: Date | null) =>
      quoteRegistration(CONFERENCE_2026_FEES, 'REGULAR', 'US', false, after, extendedUntil);
    expect(quote(null)).toMatchObject({ timing: 'REGULAR', amountMinor: 15000 });
    expect(quote(new Date('2026-11-30T00:00:00.000Z'))).toMatchObject({
      timing: 'EARLY',
      amountMinor: 12500,
    });
    // Once the paper's own cut-off passes, the regular rate applies again.
    expect(quote(new Date('2026-11-24T00:00:00.000Z'))).toMatchObject({ timing: 'REGULAR' });
    // An extension can never shorten the conference's early-bird period.
    expect(
      quoteRegistration(
        CONFERENCE_2026_FEES,
        'REGULAR',
        'US',
        false,
        early,
        new Date('2026-11-01T00:00:00.000Z'),
      ),
    ).toMatchObject({ timing: 'EARLY' });
  });

  it('charges $50 for a later accepted paper in either category and time period', () => {
    for (const audience of ['REGULAR', 'STUDENT'] as const) {
      for (const now of [early, regular]) {
        expect(quoteRegistration(CONFERENCE_2026_FEES, audience, 'GB', true, now)).toMatchObject({
          amountMinor: 5000,
          regularAmountMinor: 5000,
          isAdditionalPaper: true,
        });
      }
    }
  });

  it('requires an explicit country and INR rate rather than inventing conversion', () => {
    expect(() => quoteRegistration(CONFERENCE_2026_FEES, 'REGULAR', null, false, early)).toThrow(
      'country',
    );
    expect(() => quoteRegistration(CONFERENCE_2026_FEES, 'REGULAR', 'IN', false, early)).toThrow(
      'not configured',
    );
  });

  it('charges payers in the local-price country in its currency, and everyone else in the base one', () => {
    const schedule = {
      currency: 'EUR',
      localPrice: { country: 'PL', currency: 'PLN', rate: 4.3 },
      matrix: {
        REGULAR: { EARLY: 10000, REGULAR: 12000 },
        STUDENT: { EARLY: 5000, REGULAR: 6000 },
      },
    };

    expect(quoteRegistration(schedule, 'REGULAR', 'PL', false, early)).toMatchObject({
      // The regular price, because this schedule has no early price.
      amountMinor: 51600,
      currency: 'PLN',
    });
    expect(quoteRegistration(schedule, 'REGULAR', 'DE', false, early)).toMatchObject({
      amountMinor: 12000,
      currency: 'EUR',
    });
    expect(() => quoteRegistration(schedule, 'REGULAR', null, false, early)).toThrow('country');
  });

  it('asks for no country when there is no local price', () => {
    const schedule = {
      currency: 'EUR',
      matrix: {
        REGULAR: { EARLY: 10000, REGULAR: 12000 },
        STUDENT: { EARLY: 5000, REGULAR: 6000 },
      },
    };

    expect(quoteRegistration(schedule, 'REGULAR', null, false, early)).toMatchObject({
      amountMinor: 12000,
      currency: 'EUR',
    });
  });

  it('converts Indian fees to paise and preserves the regular equivalent for student rejection', () => {
    const schedule = { ...CONFERENCE_2026_FEES, domesticInrPerUsd: 83.27 };
    expect(quoteRegistration(schedule, 'STUDENT', 'IN', false, early)).toMatchObject({
      amountMinor: 624525,
      regularAmountMinor: 1040875,
      currency: 'INR',
    });
    expect(quoteRegistration(schedule, 'STUDENT', 'IN', true, regular)).toMatchObject({
      amountMinor: 416350,
      regularAmountMinor: 416350,
      currency: 'INR',
    });
  });

  it('keeps existing single-currency conference schedules compatible', () => {
    const schedule = { ...CONFERENCE_2026_FEES, currency: 'INR', additionalPaperMinor: undefined };
    expect(quoteRegistration(schedule, 'REGULAR', null, true, early)).toMatchObject({
      amountMinor: 12500,
      currency: 'INR',
      isAdditionalPaper: false,
    });
  });
});

describe('when the early rate ends', () => {
  const schedule = (earlyBirdEndsAt?: string) =>
    ({
      currency: 'INR',
      ...(earlyBirdEndsAt ? { earlyBirdEndsAt } : {}),
      matrix: { REGULAR: { EARLY: 100, REGULAR: 200 }, STUDENT: { EARLY: 50, REGULAR: 100 } },
    }) as never;
  const date = '2026-12-01T18:29:00.000Z';

  it('ends at the date and time itself, not after it', () => {
    expect(earlyRateHasEnded(schedule(date), null, new Date('2026-12-01T18:28:59.999Z'))).toBe(
      false,
    );
    expect(earlyRateHasEnded(schedule(date), null, new Date(date))).toBe(true);
    expect(earlyRateHasEnded(schedule(date), null, new Date('2026-12-02T08:00:00.000Z'))).toBe(
      true,
    );
  });

  it('follows a later date given to one paper, and ends then', () => {
    const extended = new Date('2026-12-05T18:29:00.000Z');
    expect(earlyRateHasEnded(schedule(date), extended, new Date('2026-12-03T00:00:00.000Z'))).toBe(
      false,
    );
    expect(earlyRateHasEnded(schedule(date), extended, extended)).toBe(true);
  });

  it('has nothing to end when no date is set', () => {
    expect(earlyRateHasEnded(schedule(), null, new Date('2030-01-01T00:00:00.000Z'))).toBe(false);
  });
});
