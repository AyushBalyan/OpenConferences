import { describe, expect, it } from 'vitest';
import { graceDaysFor, netPaidMinor, overdueFrom } from './discard-sweep.js';

const deadlineAt = new Date('2027-03-01T00:00:00.000Z');
const pending = {
  status: 'PENDING',
  amountDueMinor: 15000,
  deadlineAt,
  additionalGraceUntil: null,
};

describe('non-payment sweep', () => {
  it('counts captured money less completed refunds', () => {
    expect(
      netPaidMinor([
        { status: 'CAPTURED', kind: 'INITIAL', amountMinor: 15000 },
        { status: 'REFUNDED', kind: 'REFUND', amountMinor: 5000 },
        { status: 'CREATED', kind: 'REFUND', amountMinor: 9999 },
        { status: 'FAILED', kind: 'INITIAL', amountMinor: 15000 },
      ]),
    ).toBe(10000);
  });

  it('never marks a paid registration overdue', () => {
    expect(overdueFrom(pending, 15000, 7)).toBeNull();
  });

  it('starts counting after the deadline plus the grace days', () => {
    expect(overdueFrom(pending, 0, 7)).toEqual(new Date('2027-03-08T00:00:00.000Z'));
  });

  it('uses the top-up grace date for a registration that owes more', () => {
    const until = new Date('2027-04-01T00:00:00.000Z');
    const owing = {
      ...pending,
      status: 'ADDITIONAL_PAYMENT_REQUIRED',
      additionalGraceUntil: until,
    };

    expect(overdueFrom(owing, 10000, 7)).toEqual(until);
  });

  it('takes the grace days from the conference once it has set them', () => {
    expect(graceDaysFor({}, 7)).toBe(7);
    expect(graceDaysFor({ 'registration.graceDays': 2 }, 7)).toBe(2);
  });
});
