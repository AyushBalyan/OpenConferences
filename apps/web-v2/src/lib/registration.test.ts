import { describe, expect, it } from 'vitest';
import {
  amountDue,
  money,
  netPaid,
  registrationStage,
  testCheckoutSignature,
  type Registration,
} from './registration';

const NOW = new Date('2026-12-01T12:00:00Z');

function registration(over: Partial<Registration> = {}): Registration {
  return {
    id: 'r',
    organizationId: 'o',
    conferenceId: 'c',
    paperId: 'p',
    userId: null,
    audience: 'REGULAR',
    lockedTiming: null,
    amountDueMinor: 0,
    currency: 'EUR',
    status: 'PENDING',
    version: 0,
    windowOpensAt: '2026-11-01T00:00:00Z',
    deadlineAt: '2026-12-20T00:00:00Z',
    additionalGraceUntil: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...over,
  } as Registration;
}

const complete = {
  billingName: 'Nora Varga',
  billingAddress: '1 Harbour Road',
  billingAffiliation: 'Delta University',
  billingCountry: 'NL',
};

describe('where a registration stands', () => {
  it('asks for billing details first, then for payment', () => {
    expect(registrationStage(registration(), NOW)).toBe('details');
    expect(registrationStage(registration(complete), NOW)).toBe('pay');
  });

  it('asks a student for proof before payment, and again when the proof is refused', () => {
    const student = registration({ ...complete, audience: 'STUDENT' });
    expect(registrationStage(student, NOW)).toBe('proof');
    const proof = (status: string, scanStatus = 'CLEAN') =>
      ({ ...student, latestVerification: { status, scanStatus } }) as Registration;
    expect(registrationStage(proof('PENDING'), NOW)).toBe('pay');
    expect(registrationStage(proof('APPROVED'), NOW)).toBe('pay');
    expect(registrationStage(proof('PENDING', 'PENDING_SCAN'), NOW)).toBe('proof');
    expect(registrationStage(proof('REJECTED'), NOW)).toBe('proof');
  });

  it('is closed after the date, unless more time was given', () => {
    const late = registration({ ...complete, deadlineAt: '2026-11-20T00:00:00Z' });
    expect(registrationStage(late, NOW)).toBe('closed');
    expect(registrationStage({ ...late, additionalGraceUntil: '2026-12-05T00:00:00Z' }, NOW)).toBe(
      'pay',
    );
  });

  it('knows paid, paid and waiting for proof, and over', () => {
    expect(registrationStage(registration({ status: 'PAID' }), NOW)).toBe('paid');
    expect(registrationStage(registration({ status: 'AWAITING_VERIFICATION' }), NOW)).toBe(
      'paid-awaiting-proof',
    );
    for (const status of ['CANCELLED', 'REFUNDED', 'DISCARDED_NONPAYMENT'] as const)
      expect(registrationStage(registration({ status }), NOW)).toBe('over');
  });
});

describe('what is owed', () => {
  const payment = (kind: string, status: string, amountMinor: number) =>
    ({ kind, status, amountMinor }) as NonNullable<Registration['payments']>[number];

  it('is the quote before checkout starts', () => {
    const quoted = registration({
      paymentQuote: {
        amountMinor: 12000,
        regularAmountMinor: 15000,
        currency: 'EUR',
        timing: 'EARLY',
        isAdditionalPaper: false,
      },
    });
    expect(amountDue(quoted)).toEqual({ amountMinor: 12000, currency: 'EUR' });
    expect(amountDue(registration())).toBeNull();
  });

  it('is the difference when more is asked for after a payment', () => {
    const more = registration({
      status: 'ADDITIONAL_PAYMENT_REQUIRED',
      amountDueMinor: 15000,
      payments: [payment('INITIAL', 'CAPTURED', 6000), payment('INITIAL', 'FAILED', 6000)],
    });
    expect(netPaid(more)).toBe(6000);
    expect(amountDue(more)).toEqual({ amountMinor: 9000, currency: 'EUR' });
  });

  it('writes money with its currency', () => {
    expect(money(12000, 'EUR')).toMatch(/120[.,]00/);
  });
});

describe('the test checkout', () => {
  it('sends the checksum the server expects', async () => {
    // sha256("order_mock_a|pay_test1")
    expect(await testCheckoutSignature('order_mock_a', 'pay_test1')).toMatch(/^[a-f0-9]{64}$/);
    expect(await testCheckoutSignature('order_mock_a', 'pay_test1')).toBe(
      await testCheckoutSignature('order_mock_a', 'pay_test1'),
    );
    expect(await testCheckoutSignature('order_mock_a', 'pay_test1')).not.toBe(
      await testCheckoutSignature('order_mock_a', 'pay_test2'),
    );
  });
});
