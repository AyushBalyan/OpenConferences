import { describe, expect, it } from 'vitest';
import { deadlineNote, needsReview, registrationsCsv, type RegistrationRow } from './registrations';

const now = new Date('2026-12-10T12:00:00.000Z');
const row = (over: Partial<RegistrationRow>): RegistrationRow =>
  ({
    paperTitle: 'A paper',
    submissionNumber: 'EX-1',
    billingName: 'Asha Rao',
    billingEmail: 'asha@example.org',
    audience: 'REGULAR',
    status: 'PENDING',
    amountDueMinor: 20000,
    currency: 'EUR',
    deadlineAt: '2026-12-13T12:00:00.000Z',
    registeredAt: null,
    earlyBirdExtendedUntil: null,
    ...over,
  }) as RegistrationRow;

describe('the payment date of a registration', () => {
  it('is counted only while something is still to pay', () => {
    expect(deadlineNote(row({}), now)).toEqual({ text: '3 days left', tone: 'attention' });
    expect(deadlineNote(row({ deadlineAt: '2026-12-08T12:00:00.000Z' }), now)).toEqual({
      text: 'Overdue by 2 days',
      tone: 'late',
    });
    expect(deadlineNote(row({ deadlineAt: '2026-12-10T12:00:00.000Z' }), now)?.text).toBe(
      'Due today',
    );
    expect(deadlineNote(row({ deadlineAt: '2027-01-30T12:00:00.000Z' }), now)?.tone).toBe(
      'neutral',
    );
    expect(deadlineNote(row({ status: 'PAID' }), now)).toBeNull();
    expect(deadlineNote(row({ status: 'ADDITIONAL_PAYMENT_REQUIRED' }), now)).not.toBeNull();
  });
});

describe('student proof', () => {
  it('needs a look until it is approved or refused', () => {
    expect(needsReview({ status: 'PENDING' })).toBe(true);
    expect(needsReview({ status: 'CLARIFICATION_REQUESTED' })).toBe(true);
    expect(needsReview({ status: 'APPROVED' })).toBe(false);
  });
});

describe('the export', () => {
  it('quotes what needs it and never lets a cell run as a formula', () => {
    const csv = registrationsCsv([
      row({ paperTitle: 'Tides, "again"', billingName: '=HYPERLINK("x")' }),
    ]);
    const [head, line] = csv.split('\n');
    expect(head).toContain('Paper number,Paper,Billing name');
    expect(line).toContain('"Tides, ""again"""');
    expect(line).toContain(`"'=HYPERLINK(""x"")"`);
    expect(line).toContain('Waiting for payment,200.00,EUR');
  });
});
