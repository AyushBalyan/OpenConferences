import { createHash, createHmac, randomUUID } from 'node:crypto';
import { getConfig } from '@openconferences/config/env';
import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreateOrderInput,
  CreateOrderResult,
  ParsedWebhookEvent,
  PaymentProvider,
  RefundInput,
  RefundResult,
  ProviderPaymentRecord,
  ProviderRefundRecord,
} from './payment-provider.interface';

type PendingMockOrder = {
  orderId: string;
  amountMinor: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
};

const refunds = new Map<string, RefundResult>();
const pendingOrders = new Map<string, PendingMockOrder>();
/** Test checkouts that were confirmed in a browser: payment id to order id. */
const checkouts = new Map<string, string>();

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    // Letters and digits only after "order_", the shape the verify route accepts.
    const orderId = `order_mock${randomUUID().replace(/-/g, '')}`;
    pendingOrders.set(orderId, {
      orderId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      receipt: input.receipt,
      notes: input.notes,
    });

    return {
      orderId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      raw: { id: orderId, amount: input.amountMinor, currency: input.currency },
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const expected = createHmac('sha256', 'mock-webhook-secret').update(rawBody).digest('hex');
    return signature === expected;
  }

  parseWebhook(payload: unknown): ParsedWebhookEvent | null {
    const data = payload as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id: string;
            order_id: string;
            amount: number;
            currency: string;
            created_at?: number;
          };
        };
      };
    };

    if (data.event !== 'payment.captured') {
      return null;
    }

    const entity = data.payload?.payment?.entity;
    if (!entity?.order_id || !entity.id) {
      return null;
    }

    return {
      eventType: 'payment.captured',
      orderId: entity.order_id,
      paymentId: entity.id,
      amountMinor: entity.amount,
      currency: entity.currency,
      capturedAt: new Date((entity.created_at ?? Date.now() / 1000) * 1000),
      raw: payload,
    };
  }

  getKeyId(): string {
    return 'mock_key_id';
  }

  /**
   * The mock has no provider behind it, so normally there is no result to
   * trust. With the test checkout switched on (local development and browser
   * tests, never production) the app shows its own "test payment" step and
   * reports it with a checksum of the order and payment ids. That is not a
   * secret: it only keeps the shape of a real provider's answer.
   */
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    if (!getConfig().billing.testCheckout) return false;
    if (!pendingOrders.has(orderId)) return false;
    if (signature !== testCheckoutSignature(orderId, paymentId)) return false;
    checkouts.set(paymentId, orderId);
    return true;
  }

  async fetchPayment(paymentId: string): Promise<ProviderPaymentRecord> {
    const order = pendingOrders.get(checkouts.get(paymentId) ?? '');
    if (!order || !getConfig().billing.testCheckout) {
      throw new NotFoundException(`The mock provider holds no payment ${paymentId}`);
    }
    return {
      id: paymentId,
      order_id: order.orderId,
      amount: order.amountMinor,
      currency: order.currency,
      status: 'captured',
      captured: true,
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  /** Mock payments are captured only through its webhook. */
  async fetchOrderPayments(): Promise<ProviderPaymentRecord[]> {
    return [];
  }

  async fetchRefund(_paymentId: string, refundId: string): Promise<ProviderRefundRecord> {
    throw new NotFoundException(`The mock provider holds no refund ${refundId}`);
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const existing = refunds.get(input.idempotencyKey);
    if (existing) return existing;
    const refundId = `rfnd_mock_${randomUUID()}`;
    const result = {
      refundId,
      amountMinor: input.amountMinor,
      raw: {
        id: refundId,
        amount: input.amountMinor,
        status: 'processed',
        payment_id: input.paymentId,
      },
    };
    refunds.set(input.idempotencyKey, result);
    return result;
  }

  getPendingOrder(orderId: string): PendingMockOrder | undefined {
    return pendingOrders.get(orderId);
  }

  buildCaptureWebhook(orderId: string, paymentId?: string): unknown {
    const order = pendingOrders.get(orderId);
    if (!order) {
      throw new Error(`Mock order not found: ${orderId}`);
    }

    return {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId ?? `pay_mock_${randomUUID()}`,
            order_id: orderId,
            amount: order.amountMinor,
            currency: order.currency,
            status: 'captured',
            created_at: Math.floor(Date.now() / 1000),
          },
        },
      },
    };
  }

  signWebhookPayload(rawBody: Buffer): string {
    return createHmac('sha256', 'mock-webhook-secret').update(rawBody).digest('hex');
  }
}

/** What the app's test payment step sends as its "signature". */
export function testCheckoutSignature(orderId: string, paymentId: string): string {
  return createHash('sha256').update(`${orderId}|${paymentId}`).digest('hex');
}

export function resetMockPaymentProvider(): void {
  pendingOrders.clear();
  checkouts.clear();
  refunds.clear();
}
