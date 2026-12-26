import {
  Controller,
  Headers,
  Post,
  Req,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { withTenantContext } from '@openconferences/db';
import type { Request } from 'express';
import { getConfig } from '@openconferences/config/env';
import { verifyReconciliationRequest } from './reconciliation-auth';
import { PaymentsService } from './payments.service';

type RawBodyRequest = Request & { rawBody?: Buffer };

@Controller()
export class WebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('webhooks/razorpay')
  async razorpayWebhook(
    @Req() req: RawBodyRequest,
    @Headers('x-razorpay-signature') signature: string,
    @Headers('x-razorpay-event-timestamp') timestamp?: string,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const result = await this.payments.handleWebhook(rawBody, signature ?? '', timestamp);
    return result;
  }
  /**
   * The address an organisation's own payment account sends its notifications
   * to. The account must exist; the notification is then handled exactly as on
   * the older shared address above, which stays for the account in use today.
   */
  @Post('webhooks/payments/:accountId')
  async accountWebhook(
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Req() req: RawBodyRequest,
    @Headers('x-razorpay-signature') signature: string,
    @Headers('x-razorpay-event-timestamp') timestamp?: string,
  ) {
    const account = await withTenantContext({}, (tx) =>
      tx.paymentAccount.findUnique({ where: { id: accountId }, select: { id: true } }),
    );
    if (!account) throw new NotFoundException('Payment account not found');
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.payments.handleWebhook(rawBody, signature ?? '', timestamp);
  }

  @Post('internal/billing/reconcile')
  async reconcile(
    @Req() req: RawBodyRequest,
    @Headers('x-reconcile-signature') signature = '',
    @Headers('x-reconcile-timestamp') timestamp = '',
  ) {
    const body = req.rawBody;
    if (!body || !verifyReconciliationRequest(body, signature, timestamp, getConfig().auth.secret))
      throw new ForbiddenException('Invalid reconciliation signature');
    const input = req.body as { paymentId?: string };
    if (input.paymentId && !/^[a-f0-9-]{36}$/i.test(input.paymentId))
      throw new BadRequestException('Invalid payment ID');
    return this.payments.runReconciliation(input.paymentId);
  }
}
