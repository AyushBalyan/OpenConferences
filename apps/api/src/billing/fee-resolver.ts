import {
  billingFeeScheduleSchema,
  legacyLocalPriceProblem,
  localPriceOf,
  type FeeAudience,
  type FeeTiming,
  type BillingFeeSchedule,
  type PaymentQuote,
} from '@openconferences/schemas';

export function parseFeeSchedule(raw: unknown): BillingFeeSchedule {
  const result = billingFeeScheduleSchema.safeParse(raw);
  if (!result.success) {
    throw new Error('Conference fee schedule is not configured');
  }
  return result.data;
}

export function resolveTiming(capturedAt: Date, earlyBirdEndsAt: Date | null): FeeTiming {
  if (!earlyBirdEndsAt) {
    return 'REGULAR';
  }
  return capturedAt < earlyBirdEndsAt ? 'EARLY' : 'REGULAR';
}

export function resolveMatrixAmount(
  feeSchedule: BillingFeeSchedule,
  audience: FeeAudience,
  timing: FeeTiming,
): number {
  const audienceMatrix = feeSchedule.matrix[audience];
  if (!audienceMatrix) {
    throw new Error(`Fee matrix missing audience: ${audience}`);
  }
  const amount = audienceMatrix[timing];
  if (amount === undefined) {
    throw new Error(`Fee matrix missing timing cell: ${audience}/${timing}`);
  }
  return amount;
}

export function getEarlyBirdEndsAt(
  feeSchedule: BillingFeeSchedule,
  _conferenceRegistrationDueAt: Date | null,
): Date | null {
  if (feeSchedule.earlyBirdEndsAt) {
    return new Date(feeSchedule.earlyBirdEndsAt);
  }
  return null;
}

/**
 * The early-bird cut-off that applies to one registration: the conference's, or
 * the later date an organiser granted to that paper.
 */
export function effectiveEarlyBirdEndsAt(
  conferenceEndsAt: Date | null,
  extendedUntil: Date | null | undefined,
): Date | null {
  if (!extendedUntil) return conferenceEndsAt;
  if (!conferenceEndsAt) return extendedUntil;
  return extendedUntil > conferenceEndsAt ? extendedUntil : conferenceEndsAt;
}

/**
 * True once the early rate no longer applies to a registration: its early-bird
 * date (the conference's, or the later one granted to the paper) has been
 * reached. The early rate ends at that moment for everyone, whether or not a
 * checkout was opened before it. With no date set there is nothing to end, so
 * a price that was already fixed is left alone.
 */
export function earlyRateHasEnded(
  feeSchedule: BillingFeeSchedule,
  extendedUntil: Date | null | undefined,
  at: Date,
): boolean {
  const endsAt = effectiveEarlyBirdEndsAt(getEarlyBirdEndsAt(feeSchedule, null), extendedUntil);
  return endsAt !== null && at >= endsAt;
}

export function getRegistrationDeadline(
  feeSchedule: BillingFeeSchedule,
  conferenceRegistrationDueAt: Date | null,
): Date {
  if (feeSchedule.registrationDeadlineAt) {
    return new Date(feeSchedule.registrationDeadlineAt);
  }
  if (conferenceRegistrationDueAt) {
    return conferenceRegistrationDueAt;
  }
  throw new Error('Registration deadline is not configured');
}

/**
 * The conference-wide registration deadline, or null when none is configured.
 * Unlike getRegistrationDeadline this tolerates a missing or invalid fee schedule.
 */
export function conferenceRegistrationDeadline(
  rawFeeSchedule: unknown,
  conferenceRegistrationDueAt: Date | null,
): Date | null {
  const parsed = billingFeeScheduleSchema.safeParse(rawFeeSchedule);
  const override = parsed.success ? parsed.data.registrationDeadlineAt : null;
  if (override) return new Date(override);
  return conferenceRegistrationDueAt;
}

export function estimateProvisionalAmount(
  feeSchedule: BillingFeeSchedule,
  audience: FeeAudience,
  now: Date = new Date(),
): number {
  const earlyBirdEndsAt = getEarlyBirdEndsAt(feeSchedule, null);
  const timing = resolveTiming(now, earlyBirdEndsAt);
  return resolveMatrixAmount(feeSchedule, audience, timing);
}

export function quoteRegistration(
  schedule: BillingFeeSchedule,
  audience: FeeAudience,
  country: string | null,
  hasPaidBasePaper: boolean,
  now = new Date(),
  earlyBirdExtendedUntil: Date | null = null,
): PaymentQuote {
  const timing = resolveTiming(
    now,
    effectiveEarlyBirdEndsAt(getEarlyBirdEndsAt(schedule, null), earlyBirdExtendedUntil),
  );
  const isAdditionalPaper = hasPaidBasePaper && schedule.additionalPaperMinor !== undefined;
  let amountMinor = isAdditionalPaper
    ? schedule.additionalPaperMinor!
    : resolveMatrixAmount(schedule, audience, timing);
  let regularAmountMinor = isAdditionalPaper
    ? schedule.additionalPaperMinor!
    : resolveMatrixAmount(schedule, 'REGULAR', timing);
  let currency = schedule.currency;
  const local = localPriceOf(schedule);
  if (local) {
    // The price depends on where the payer is billed, so that must be known.
    if (!country) throw new Error('Save your billing country before payment.');
    if (country === local.country) {
      // Minor units of one currency × rate = minor units of the other. The
      // rounded amount is fixed on the order when it is created.
      amountMinor = Math.round(amountMinor * local.rate);
      regularAmountMinor = Math.round(regularAmountMinor * local.rate);
      currency = local.currency;
    }
  } else {
    const problem = legacyLocalPriceProblem(schedule, country);
    if (problem === 'COUNTRY_NEEDED') throw new Error('Save your billing country before payment.');
    if (problem === 'RATE_NEEDED') {
      throw new Error(
        'Local registration pricing is not configured. Please contact the organizers.',
      );
    }
  }
  if (
    ![amountMinor, regularAmountMinor].every(
      (amount) => Number.isSafeInteger(amount) && amount >= 100 && amount <= 2_147_483_647,
    )
  ) {
    throw new Error('Registration pricing is invalid. Please contact the organizers.');
  }
  return { amountMinor, regularAmountMinor, currency, timing, isAdditionalPaper };
}
