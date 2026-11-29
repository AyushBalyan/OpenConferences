export type CreateOrderInput = {
  amountMinor: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
};

export type CreateOrderResult = {
  orderId: string;
  amountMinor: number;
  currency: string;
  raw: unknown;
};

export type ParsedWebhookEvent = {
  eventType: string;
  orderId: string;
  paymentId: string;
  amountMinor: number;
  currency: string;
  capturedAt: Date;
  raw: unknown;
};

export type RefundInput = {
  paymentId: string;
  amountMinor: number;
  idempotencyKey: string;
  notes?: Record<string, string>;
};

export type RefundResult = {
  refundId: string;
  amountMinor: number;
  raw: unknown;
};

/** A payment as the provider reports it when asked directly. */
export type ProviderPaymentRecord = {
  id: string;
  order_id: string;
  /** In minor units. */
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  /** Seconds since 1970. */
  created_at: number;
};

/** A refund as the provider reports it when asked directly. */
export type ProviderRefundRecord = {
  id: string;
  payment_id: string;
  /** In minor units. */
  amount: number;
  currency: string;
  status: string;
};

/**
 * Everything the product needs from a payment provider. The payment service
 * talks to providers only through this, so adding a provider means writing
 * one class and nothing else.
 */
export interface PaymentProvider {
  readonly name: string;
  /** The public identifier the checkout in the browser is opened with. */
  getKeyId(): string;
  createOrder(input: CreateOrderInput): Promise<CreateOrderResult>;
  /** Whether the result the browser reports for a checkout was signed by the provider. */
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(rawBody: Buffer, signature: string, timestamp?: string): boolean;
  parseWebhook(payload: unknown): ParsedWebhookEvent | null;
  fetchPayment(paymentId: string): Promise<ProviderPaymentRecord>;
  fetchOrderPayments(orderId: string): Promise<ProviderPaymentRecord[]>;
  refund(input: RefundInput): Promise<RefundResult>;
  fetchRefund(paymentId: string, refundId: string): Promise<ProviderRefundRecord>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
