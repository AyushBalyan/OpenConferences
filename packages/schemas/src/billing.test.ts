import { describe, expect, it } from 'vitest';
import { registrationSetupProblems, verifyPaymentSchema } from './billing.js';

const signature = 'a'.repeat(64);

describe('confirming a payment', () => {
  it('accepts the provider-neutral names and the older ones alike', () => {
    const neutral = verifyPaymentSchema.parse({
      providerPaymentId: 'pay_123',
      providerOrderId: 'order_123',
      signature,
    });
    const older = verifyPaymentSchema.parse({
      razorpay_payment_id: 'pay_123',
      razorpay_order_id: 'order_123',
      razorpay_signature: signature,
    });

    expect(neutral).toEqual(older);
  });

  it('refuses a result with a part missing', () => {
    expect(verifyPaymentSchema.safeParse({ providerPaymentId: 'pay_123' }).success).toBe(false);
  });
});

describe('registration setup', () => {
  const feeSchedule = {
    currency: 'USD',
    matrix: { REGULAR: { EARLY: 100, REGULAR: 200 }, STUDENT: { EARLY: 50, REGULAR: 100 } },
  };

  it('is ready with fees and a deadline', () => {
    expect(registrationSetupProblems({ feeSchedule, deadline: new Date() })).toEqual([]);
  });

  it('names each thing that is missing', () => {
    expect(registrationSetupProblems({ feeSchedule: null, deadline: null })).toEqual([
      'Set the currency and the fees',
      'Set the registration deadline',
    ]);
  });
});
