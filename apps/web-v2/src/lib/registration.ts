import type { z } from 'zod';
import type { registrationDetailSchema } from '@openconferences/schemas';

export type Registration = z.infer<typeof registrationDetailSchema>;

/** An amount in minor units as a person reads it: "EUR 120.00" becomes "€120.00". */
export function money(amountMinor: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(
      amountMinor / 100,
    );
  } catch {
    return `${(amountMinor / 100).toFixed(2)} ${currency}`;
  }
}

/** A country code as its name, in the reader's language. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** What has been paid and not refunded, in minor units. */
export function netPaid(registration: Registration): number {
  let total = 0;
  for (const payment of registration.payments ?? []) {
    if (payment.kind === 'REFUND') {
      if (payment.status === 'REFUNDED' || payment.status === 'PARTIALLY_REFUNDED')
        total -= payment.amountMinor;
    } else if (payment.status === 'CAPTURED') total += payment.amountMinor;
  }
  return Math.max(0, total);
}

export type RegistrationStage =
  | 'details' // billing details are still to be saved
  | 'proof' // a student rate needs proof before paying
  | 'pay'
  | 'paid-awaiting-proof'
  | 'paid'
  | 'closed' // the date passed without payment
  | 'over'; // cancelled, refunded or discarded

/** Whether the saved details are enough to pay with. */
export function detailsComplete(registration: Registration): boolean {
  return Boolean(
    registration.billingName?.trim() &&
    registration.billingAddress?.trim() &&
    registration.billingAffiliation?.trim() &&
    registration.billingCountry,
  );
}

/** Where a registration stands, which decides what its section shows. */
export function registrationStage(registration: Registration, now: Date): RegistrationStage {
  const { status } = registration;
  if (status === 'PAID') return 'paid';
  if (status === 'AWAITING_VERIFICATION') return 'paid-awaiting-proof';
  if (status === 'CANCELLED' || status === 'REFUNDED' || status === 'DISCARDED_NONPAYMENT')
    return 'over';
  const closes = registration.additionalGraceUntil ?? registration.deadlineAt;
  if (new Date(closes).getTime() < now.getTime()) return 'closed';
  if (status === 'ADDITIONAL_PAYMENT_REQUIRED') return 'pay';
  if (!detailsComplete(registration)) return 'details';
  if (registration.audience === 'STUDENT') {
    const proof = registration.latestVerification;
    const usable =
      proof &&
      (proof.status === 'PENDING' || proof.status === 'APPROVED') &&
      proof.scanStatus !== 'PENDING_SCAN' &&
      proof.scanStatus !== 'INFECTED';
    if (!usable) return 'proof';
  }
  return 'pay';
}

/** What is owed now, in minor units, with its currency. Null when it cannot be worked out yet. */
export function amountDue(
  registration: Registration,
): { amountMinor: number; currency: string } | null {
  if (registration.status === 'ADDITIONAL_PAYMENT_REQUIRED')
    return {
      amountMinor: Math.max(0, registration.amountDueMinor - netPaid(registration)),
      currency: registration.currency,
    };
  if (registration.paymentQuote)
    return {
      amountMinor: registration.paymentQuote.amountMinor,
      currency: registration.paymentQuote.currency,
    };
  if (registration.amountDueMinor > 0)
    return { amountMinor: registration.amountDueMinor, currency: registration.currency };
  return null;
}

/** The checksum the test checkout sends in place of a provider's signature. */
export async function testCheckoutSignature(orderId: string, paymentId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${orderId}|${paymentId}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
