import { createHmac, randomUUID } from 'node:crypto';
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

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const orderId = `order_mock_${randomUUID()}`;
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

  /** The mock has no checkout in a browser, so there is never a result to trust. */
  verifyCheckoutSignature(): boolean {
    return false;
  }

  async fetchPayment(paymentId: string): Promise<ProviderPaymentRecord> {
    throw new NotFoundException(`The mock provider holds no payment ${paymentId}`);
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

export function resetMockPaymentProvider(): void {
  pendingOrders.clear();
  refunds.clear();
}
