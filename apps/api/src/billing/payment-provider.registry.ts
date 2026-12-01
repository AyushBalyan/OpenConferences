import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { getConfig } from '@openconferences/config/env';
import { MockPaymentProvider } from './mock-payment.provider';
import type { PaymentProvider } from './payment-provider.interface';
import { RazorpayProvider } from './razorpay.provider';

@Injectable()
export class PaymentProviderRegistry {
  constructor(
    private readonly razorpay: RazorpayProvider,
    private readonly mock: MockPaymentProvider,
  ) {}

  resolve(_organizationId?: string, _currency?: string): PaymentProvider {
    const config = getConfig();
    if (config.isTest || config.billing.testCheckout) {
      return this.mock;
    }
    if (!config.razorpay.keyId || !config.razorpay.keySecret) {
      throw new ServiceUnavailableException(
        'Online payments are not configured. Please contact the organizers.',
      );
    }
    return this.razorpay;
  }

  /** The provider a stored payment was taken with. */
  byName(name: string): PaymentProvider {
    if (name === this.razorpay.name) return this.razorpay;
    if (name === this.mock.name) return this.mock;
    throw new ServiceUnavailableException(`Payment provider ${name} is not available`);
  }

  getKeyId(): string {
    const config = getConfig();
    if (config.isTest || config.billing.testCheckout || !config.razorpay.keyId) {
      return 'mock_key_id';
    }
    return this.razorpay.getKeyId();
  }

  getMockProvider(): MockPaymentProvider {
    return this.mock;
  }
}
