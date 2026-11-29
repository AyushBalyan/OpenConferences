/**
 * The local price of a fee schedule: payers billed in one country are charged
 * in that country's currency, at a rate the organiser sets.
 *
 * This is the one file in the code allowed to name a country and a currency
 * (decision D17, point 5). Older fee schedules, and the current web app, hold
 * the same thing as a single number under a key that names both. Everything
 * else reads the general form through `localPriceOf`. The file goes when
 * `apps/web` does.
 */

export type LocalPrice = {
  /** Two-letter country of the payers this applies to. */
  country: string;
  /** The currency those payers are charged in. */
  currency: string;
  /** Units of that currency for one unit of the conference currency. */
  rate: number;
};

type FeeScheduleLike = {
  currency?: unknown;
  localPrice?: unknown;
  domesticInrPerUsd?: unknown;
};

const finitePositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const usableRate = (value: unknown): value is number => finitePositive(value) && value <= 100_000;
/** The older number was limited to 1000. */
const usableLegacyRate = (value: unknown): value is number =>
  finitePositive(value) && value <= 1000;

/** The local price of a schedule, or null when everyone pays the same currency. */
export function localPriceOf(schedule: FeeScheduleLike | null | undefined): LocalPrice | null {
  if (!schedule) return null;

  const stored = schedule.localPrice as Partial<LocalPrice> | null | undefined;
  if (
    stored &&
    typeof stored.country === 'string' &&
    typeof stored.currency === 'string' &&
    usableRate(stored.rate) &&
    stored.currency !== schedule.currency
  ) {
    return { country: stored.country, currency: stored.currency, rate: stored.rate };
  }

  // The older form: one number, for one country and one pair of currencies.
  if (schedule.currency === 'USD' && usableLegacyRate(schedule.domesticInrPerUsd)) {
    return { country: 'IN', currency: 'INR', rate: schedule.domesticInrPerUsd };
  }
  return null;
}

/**
 * The two currencies a conference's money can be reported in, and the rate
 * between them: `rate` units of `local` for one unit of `base`.
 *
 * Usually the conference currency and its local price. The older form also
 * allowed a conference priced in the local currency to hold the same number,
 * so that is honoured too.
 */
export function reportingPairOf(
  schedule: FeeScheduleLike | null | undefined,
): { base: string; local: string; rate: number } | null {
  if (!schedule) return null;
  const local = localPriceOf(schedule);
  if (local && typeof schedule.currency === 'string') {
    return { base: schedule.currency, local: local.currency, rate: local.rate };
  }
  if (schedule.currency === 'INR' && usableLegacyRate(schedule.domesticInrPerUsd)) {
    return { base: 'USD', local: 'INR', rate: schedule.domesticInrPerUsd };
  }
  return null;
}

/**
 * What the older form still asks of a payer when it has no usable rate: a
 * billing country always, and a refusal for the one country it was built for.
 * Kept so that such a conference fails as it always has, with a message,
 * instead of silently charging the wrong currency.
 */
export function legacyLocalPriceProblem(
  schedule: FeeScheduleLike,
  country: string | null,
): 'COUNTRY_NEEDED' | 'RATE_NEEDED' | null {
  if (schedule.currency !== 'USD' || schedule.localPrice || localPriceOf(schedule)) return null;
  if (!country) return 'COUNTRY_NEEDED';
  return country === 'IN' ? 'RATE_NEEDED' : null;
}

/** The currency shown when a conference has not chosen one. ISO 4217 "no currency". */
export const NO_CURRENCY = 'XXX';
