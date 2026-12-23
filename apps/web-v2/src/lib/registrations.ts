import type { z } from 'zod';
import type {
  registrationListSchema,
  studentVerificationListSchema,
} from '@openconferences/schemas';

export type RegistrationRow = z.infer<typeof registrationListSchema>['data'][number];
export type Verification = z.infer<typeof studentVerificationListSchema>['data'][number];
export type RegistrationStatus = RegistrationRow['status'];
type Tone = 'neutral' | 'good' | 'late' | 'action' | 'attention';

export const REGISTRATION_STATUS: Record<RegistrationStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Waiting for payment', tone: 'attention' },
  AWAITING_VERIFICATION: { label: 'Paid, student proof not approved', tone: 'action' },
  ADDITIONAL_PAYMENT_REQUIRED: { label: 'More to pay', tone: 'attention' },
  PAID: { label: 'Paid', tone: 'good' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
  DISCARDED_NONPAYMENT: { label: 'Closed, not paid', tone: 'late' },
};

/** The views of the list. Each is one value of the server's `status` filter. */
export const REGISTRATION_VIEWS = [
  { key: 'all', label: 'All', status: undefined, count: 'total' },
  { key: 'unpaid', label: 'Unpaid', status: 'unpaid', count: 'unpaid' },
  { key: 'overdue', label: 'Past the date', status: 'overdue', count: 'overdue' },
  { key: 'at-risk', label: 'Due in 7 days', status: 'at-risk', count: 'atRisk' },
  { key: 'paid', label: 'Paid', status: 'paid', count: 'paid' },
  {
    key: 'proof',
    label: 'Paid, proof not approved',
    status: 'AWAITING_VERIFICATION',
    count: 'awaitingVerification',
  },
] as const;
export type RegistrationView = (typeof REGISTRATION_VIEWS)[number]['key'];

export const REGISTRATION_ORDERS = [
  { key: 'opened:desc', label: 'Newest first' },
  { key: 'deadline:asc', label: 'Payment date, soonest first' },
  { key: 'amount:desc', label: 'Amount, highest first' },
  { key: 'registered:desc', label: 'Paid most recently' },
  { key: 'paper:asc', label: 'Paper title, A to Z' },
] as const;
export type RegistrationOrder = (typeof REGISTRATION_ORDERS)[number]['key'];

export function isUnpaid(row: Pick<RegistrationRow, 'status'>): boolean {
  return row.status === 'PENDING' || row.status === 'ADDITIONAL_PAYMENT_REQUIRED';
}

/** For an unpaid registration: how its payment date stands today. */
export function deadlineNote(
  row: Pick<RegistrationRow, 'status' | 'deadlineAt'>,
  now: Date,
): { text: string; tone: Tone } | null {
  if (!isUnpaid(row)) return null;
  const days = Math.ceil((new Date(row.deadlineAt).getTime() - now.getTime()) / 86_400_000);
  if (days < 0) {
    const late = -days;
    return { text: `Overdue by ${late} ${late === 1 ? 'day' : 'days'}`, tone: 'late' };
  }
  if (days === 0) return { text: 'Due today', tone: 'attention' };
  return {
    text: `${days} ${days === 1 ? 'day' : 'days'} left`,
    tone: days <= 7 ? 'attention' : 'neutral',
  };
}

export const VERIFICATION_STATUS: Record<Verification['status'], { label: string; tone: Tone }> = {
  PENDING: { label: 'Needs a look', tone: 'attention' },
  CLARIFICATION_REQUESTED: { label: 'Asked the author for more', tone: 'action' },
  APPROVED: { label: 'Approved', tone: 'good' },
  REJECTED: { label: 'Refused', tone: 'late' },
};

export function needsReview(row: Pick<Verification, 'status'>): boolean {
  return row.status === 'PENDING' || row.status === 'CLARIFICATION_REQUESTED';
}

/** A spreadsheet must not run a cell as a formula because a name starts with "=". */
function cell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function registrationsCsv(rows: ReadonlyArray<RegistrationRow>): string {
  const lines = [
    [
      'Paper number',
      'Paper',
      'Billing name',
      'Billing email',
      'Rate',
      'Status',
      'Amount',
      'Currency',
      'Pay by',
      'Paid on',
      'Early price until',
    ],
    ...rows.map((row) => [
      row.submissionNumber,
      row.paperTitle,
      row.billingName,
      row.billingEmail,
      row.audience === 'STUDENT' ? 'Student' : 'Regular',
      REGISTRATION_STATUS[row.status].label,
      (row.amountDueMinor / 100).toFixed(2),
      row.currency,
      row.deadlineAt,
      row.registeredAt,
      row.earlyBirdExtendedUntil,
    ]),
  ];
  return lines.map((line) => line.map(cell).join(',')).join('\n');
}

/** A provider can still settle pending refunds. Do not offer those funds twice. */
export function refundable(
  payments: NonNullable<import('./registration').Registration['payments']>,
) {
  let captured = 0,
    returned = 0,
    reserved = 0;
  for (const payment of payments) {
    if (payment.kind !== 'REFUND') {
      if (payment.status === 'CAPTURED') captured += payment.amountMinor;
      continue;
    }
    if (payment.status === 'FAILED') continue;
    if (payment.status === 'REFUNDED' || payment.status === 'PARTIALLY_REFUNDED')
      returned += payment.amountMinor;
    else reserved += payment.amountMinor;
  }
  return { captured, returned, reserved, available: Math.max(0, captured - returned - reserved) };
}

export function refundInput(text: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(text.trim())) return 0;
  const [whole, fraction = ''] = text.trim().split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : 0;
}
