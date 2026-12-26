import { beforeEach, describe, expect, it, vi } from 'vitest';

const testCheckout = vi.fn(() => false);

vi.mock('@openconferences/config/env', () => ({
  getConfig: () => ({ billing: { testCheckout: testCheckout() } }),
}));

import {
  MockPaymentProvider,
  resetMockPaymentProvider,
  testCheckoutSignature,
} from './mock-payment.provider';

/**
 * The test checkout lets local development and the browser tests complete a
 * payment without a provider. It must do nothing unless it is switched on.
 */
describe("the mock provider's test checkout", () => {
  const provider = new MockPaymentProvider();
  let orderId = '';

  beforeEach(async () => {
    resetMockPaymentProvider();
    testCheckout.mockReturnValue(false);
    orderId = (
      await provider.createOrder({ amountMinor: 12000, currency: 'EUR', receipt: 'r-1' } as never)
    ).orderId;
  });

  it('trusts nothing while it is switched off', async () => {
    const signature = testCheckoutSignature(orderId, 'pay_test1');
    expect(provider.verifyCheckoutSignature(orderId, 'pay_test1', signature)).toBe(false);
    await expect(provider.fetchPayment('pay_test1')).rejects.toThrow(/holds no payment/);
  });

  it('accepts its own checksum for an order it made, and reports the payment as captured', async () => {
    testCheckout.mockReturnValue(true);
    const signature = testCheckoutSignature(orderId, 'pay_test2');
    expect(provider.verifyCheckoutSignature(orderId, 'pay_test2', signature)).toBe(true);
    expect(await provider.fetchPayment('pay_test2')).toMatchObject({
      id: 'pay_test2',
      order_id: orderId,
      amount: 12000,
      currency: 'EUR',
      status: 'captured',
      captured: true,
    });
  });

  it('refuses a wrong checksum, an unknown order, and a payment it never confirmed', async () => {
    testCheckout.mockReturnValue(true);
    expect(provider.verifyCheckoutSignature(orderId, 'pay_test3', 'f'.repeat(64))).toBe(false);
    expect(
      provider.verifyCheckoutSignature(
        'order_mock_unknown',
        'pay_test3',
        testCheckoutSignature('order_mock_unknown', 'pay_test3'),
      ),
    ).toBe(false);
    await expect(provider.fetchPayment('pay_test3')).rejects.toThrow(/holds no payment/);
  });
});
