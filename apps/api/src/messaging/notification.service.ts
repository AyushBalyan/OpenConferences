import { sealInvitationMail, loadEmailProfile, type EmailProfile } from '@openconferences/db';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { getConfig } from '@openconferences/config/env';
import type { NotificationLog, NotificationStatus, Prisma } from '@openconferences/db';
import { generateId, renderEmailTemplate, withTenantContext } from '@openconferences/db';
import type { NotificationLogListDto, NotificationLogDto } from '@openconferences/schemas';
import { TemplateService } from './template.service';
import { QueueService } from '../queue/queue.service';

export type TestNotificationCapture = {
  to: string;
  subject: string;
  html: string;
  templateKey: string;
  tags?: string[];
};

/** Captures the last enqueued notification in test for integration assertions */
export let lastTestNotification: TestNotificationCapture | null = null;
export const lastTestNotifications: TestNotificationCapture[] = [];

export function resetLastTestNotification(): void {
  lastTestNotification = null;
  lastTestNotifications.length = 0;
}

/** Emails that carry a sign-in link, which is kept sealed in the email log. */
function isInvitationEmail(templateKey: string): boolean {
  return templateKey === 'reviewer.invitation' || templateKey === 'member.invitation';
}

export type EnqueueNotificationInput = {
  templateKey: string;
  to: string;
  context: Record<string, unknown>;
  organizationId?: string | null;
  conferenceId?: string | null;
  idempotencyKey?: string;
  replyTo?: string;
  tags?: string[];
  relatedEntity?: string;
  relatedEntityId?: string;
};

/**
 * The columns a list of email logs shows. The body of each email is left in
 * the database: a page of a hundred bodies is over a megabyte that the list
 * never displays.
 */
const LOG_LIST_COLUMNS = {
  id: true,
  organizationId: true,
  conferenceId: true,
  templateKey: true,
  templateVersion: true,
  toEmail: true,
  subject: true,
  status: true,
  providerMessageId: true,
  error: true,
  idempotencyKey: true,
  queuedAt: true,
  sentAt: true,
  relatedEntity: true,
  relatedEntityId: true,
  createdAt: true,
} as const;

function mapLog(row: Omit<NotificationLog, 'renderedHtml'>): NotificationLogDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    conferenceId: row.conferenceId,
    templateKey: row.templateKey,
    templateVersion: row.templateVersion,
    toEmail: row.toEmail,
    subject: row.subject,
    status: row.status,
    providerMessageId: row.providerMessageId,
    error: row.error,
    idempotencyKey: row.idempotencyKey,
    queuedAt: row.queuedAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    relatedEntity: row.relatedEntity,
    relatedEntityId: row.relatedEntityId,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly templates: TemplateService,
    private readonly queue: QueueService,
  ) {}

  async enqueue(
    input: EnqueueNotificationInput,
    transaction?: Prisma.TransactionClient,
  ): Promise<string | null> {
    const normalizedEmail = input.to.trim().toLowerCase();

    const suppressed = await withTenantContext({}, async (tx) =>
      tx.emailSuppression.findUnique({ where: { email: normalizedEmail } }),
    );

    if (suppressed) {
      this.logger.warn({ email: normalizedEmail }, 'Skipping notification — email suppressed');
      return null;
    }

    if (input.idempotencyKey) {
      const existing = await withTenantContext({}, async (tx) =>
        tx.notificationLog.findUnique({ where: { idempotencyKey: input.idempotencyKey } }),
      );

      if (existing) {
        this.logger.debug(
          { idempotencyKey: input.idempotencyKey },
          'Skipping duplicate notification',
        );
        return existing.id;
      }
    }

    const template = await this.templates.resolveForSending(
      input.organizationId,
      input.templateKey,
      input.conferenceId,
    );
    if (!template) {
      this.logger.log(
        { templateKey: input.templateKey, conferenceId: input.conferenceId },
        'Skipping notification — switched off for this conference',
      );
      return null;
    }

    const { context, profile } = await this.withConferenceBrand(input);
    const subject = renderEmailTemplate(template.subject, context, 'subject', profile);
    let html = renderEmailTemplate(template.bodyHtml, context, 'html', profile);
    let text = template.bodyText
      ? renderEmailTemplate(template.bodyText, context, 'text', profile)
      : undefined;
    // Existing organization templates keep their wording and branding. The new
    // response action must remain available before their next template revision.
    if (
      input.templateKey === 'reviewer.invitation' &&
      typeof context.declineUrl === 'string' &&
      context.declineUrl
    ) {
      if (!/\{\{\s*declineUrl\s*\}\}/.test(template.bodyHtml))
        html += renderEmailTemplate(
          '<p>To decline this invitation, <a href="{{declineUrl}}">open the decline confirmation page</a>. No login is needed.</p>',
          context,
          'html',
        );
      if (text && !/\{\{\s*declineUrl\s*\}\}/.test(template.bodyText ?? ''))
        text +=
          '\n\n' +
          renderEmailTemplate(
            'To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.',
            context,
            'text',
          );
    }

    if (getConfig().isTest) {
      lastTestNotification = {
        to: normalizedEmail,
        subject,
        html,
        templateKey: input.templateKey,
        tags: input.tags ?? [input.templateKey],
      };
      lastTestNotifications.push(lastTestNotification);
    }

    const protectedHtml = isInvitationEmail(input.templateKey)
      ? sealInvitationMail(html, getConfig().auth.secret)
      : html;
    const protectedText =
      isInvitationEmail(input.templateKey) && text
        ? sealInvitationMail(text, getConfig().auth.secret)
        : text;
    const logId = generateId();

    // Commit the receipt log and its queue job together. A scheduling failure
    // rolls back the log, so a capture retry can safely enqueue it again.
    const persist = async (tx: Prisma.TransactionClient) => {
      await tx.notificationLog.create({
        data: {
          id: logId,
          organizationId: input.organizationId ?? null,
          conferenceId: input.conferenceId ?? null,
          templateKey: input.templateKey,
          templateVersion: template.version,
          toEmail: normalizedEmail,
          subject,
          renderedHtml: protectedHtml,
          status: 'QUEUED',
          idempotencyKey: input.idempotencyKey ?? null,
          relatedEntity: input.relatedEntity ?? null,
          relatedEntityId: input.relatedEntityId ?? null,
        },
      });
      return this.queue.sendNotification(
        {
          logId,
          to: normalizedEmail,
          subject,
          html: protectedHtml,
          text: protectedText,
          replyTo: input.replyTo,
          ...(profile.senderName ? { fromName: profile.senderName } : {}),
          tags: input.tags ?? [input.templateKey],
          idempotencyKey: input.idempotencyKey,
        },
        tx,
      );
    };
    if (transaction) return persist(transaction);
    return withTenantContext({}, persist).catch(async (error: unknown) => {
      // Concurrent callback and webhook deliveries can race on the unique receipt key.
      // The winning transaction has committed both the log and its delivery job.
      if (input.idempotencyKey && (error as { code?: string })?.code === 'P2002') {
        const existing = await withTenantContext({}, (tx) =>
          tx.notificationLog.findUnique({ where: { idempotencyKey: input.idempotencyKey } }),
        );
        if (existing) return existing.id;
      }
      throw error;
    });
  }

  /**
   * The values every email shares, from the conference's and organisation's
   * profiles: where questions go, the name it is sent under, and the time
   * zone and language of its dates. Unset values fall back to the deployment's.
   */
  private async withConferenceBrand(
    input: EnqueueNotificationInput,
  ): Promise<{ context: Record<string, unknown>; profile: EmailProfile }> {
    const profile = await withTenantContext({}, (tx) =>
      loadEmailProfile(tx, {
        organizationId: input.organizationId,
        conferenceId: input.conferenceId,
      }),
    );
    // The footer of every email names where questions should go.
    const context: Record<string, unknown> = {
      contactEmail: profile.contactEmail ?? getConfig().mail.contactEmail,
      ...input.context,
    };
    if (!input.conferenceId || String(context.conferenceName ?? '').trim()) {
      return { context, profile };
    }
    const conferenceId = input.conferenceId;

    const conference = await withTenantContext({}, async (tx) =>
      tx.conference.findFirst({
        where: { id: conferenceId },
        select: { name: true },
      }),
    );

    if (conference?.name) {
      context.conferenceName = conference.name;
    }

    return { context, profile };
  }

  async listLogs(
    conferenceId: string,
    query: {
      status?: NotificationStatus;
      templateKey?: string;
      search?: string;
      cursor?: string;
      limit?: number;
    },
  ): Promise<NotificationLogListDto> {
    const limit = query.limit ?? 50;

    const logs = await withTenantContext({ conferenceId }, async (tx) =>
      tx.notificationLog.findMany({
        where: {
          conferenceId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.templateKey ? { templateKey: query.templateKey } : {}),
          ...(query.search
            ? {
                OR: [
                  { toEmail: { contains: query.search, mode: 'insensitive' as const } },
                  { subject: { contains: query.search, mode: 'insensitive' as const } },
                ],
              }
            : {}),
          ...(query.cursor ? { id: { lt: query.cursor } } : {}),
        },
        select: LOG_LIST_COLUMNS,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
    );

    const hasMore = logs.length > limit;
    const page = hasMore ? logs.slice(0, limit) : logs;

    return {
      data: page.map(mapLog),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  async resend(conferenceId: string, logId: string): Promise<{ logId: string; message: string }> {
    const original = await withTenantContext({ conferenceId }, async (tx) =>
      tx.notificationLog.findFirst({
        where: { id: logId, conferenceId },
      }),
    );

    if (!original) {
      throw new NotFoundException('Notification log not found');
    }

    if (original.status === 'QUEUED') {
      throw new ConflictException('Notification is still queued');
    }

    const template = await this.templates.resolveActiveTemplate(
      original.organizationId,
      original.templateKey,
      original.conferenceId,
    );

    const originalHtml = original.renderedHtml ?? template.bodyHtml;
    const resendHtml = isInvitationEmail(original.templateKey)
      ? sealInvitationMail(originalHtml, getConfig().auth.secret)
      : originalHtml;
    const newLogId = generateId();
    const idempotencyKey = `resend:${original.id}:${Date.now()}`;

    await withTenantContext({}, async (tx) =>
      tx.notificationLog.create({
        data: {
          id: newLogId,
          organizationId: original.organizationId,
          conferenceId: original.conferenceId,
          templateKey: original.templateKey,
          templateVersion: template.version,
          toEmail: original.toEmail,
          subject: original.subject,
          renderedHtml: resendHtml,
          status: 'QUEUED',
          idempotencyKey,
          relatedEntity: original.relatedEntity,
          relatedEntityId: original.relatedEntityId,
        },
      }),
    );

    await this.queue.sendNotification({
      logId: newLogId,
      to: original.toEmail,
      subject: original.subject,
      html: resendHtml,
      tags: [original.templateKey, 'resend'],
      idempotencyKey,
    });

    return { logId: newLogId, message: 'Notification queued for resend' };
  }
}
