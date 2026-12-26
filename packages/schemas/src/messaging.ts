import { z } from 'zod';
import { cursorPaginationQuerySchema } from './pagination.js';

export const inboxFiltersSchema = z.object({
  category: z.enum(['ACTIVITY', 'INVITATIONS']).optional(),
  response: z.enum(['ACCEPTED', 'DECLINED']).optional(),
  q: z.string().trim().max(200).optional(),
});
export type InboxFilters = z.infer<typeof inboxFiltersSchema>;

export const inboxKindSchema = z.enum(['REVIEW', 'REBUTTAL', 'CONFERENCE']);
export type InboxKind = z.infer<typeof inboxKindSchema>;
export const inboxItemSchema = z.object({
  id: z.string().uuid(),
  kind: inboxKindSchema,
  version: z.number().int(),
  paperId: z.string().uuid().nullable(),
  roundId: z.string().uuid().nullable(),
  title: z.string(),
  subject: z.string().optional(),
  eventType: z.string().optional(),
  updatedAt: z.string().datetime(),
  unread: z.boolean(),
  href: z.string(),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

export const notificationStatusSchema = z.enum(['QUEUED', 'SENT', 'FAILED', 'BOUNCED']);

export const notificationLogSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid().nullable(),
  conferenceId: z.string().uuid().nullable(),
  templateKey: z.string(),
  templateVersion: z.number().int().nullable(),
  toEmail: z.string().email(),
  subject: z.string(),
  status: notificationStatusSchema,
  providerMessageId: z.string().nullable(),
  error: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  queuedAt: z.string().datetime(),
  sentAt: z.string().datetime().nullable(),
  relatedEntity: z.string().nullable(),
  relatedEntityId: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const notificationLogListQuerySchema = z.object({
  status: notificationStatusSchema.optional(),
  templateKey: z.string().optional(),
  search: z.string().max(200).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const notificationLogListSchema = z.object({
  data: z.array(notificationLogSchema),
  nextCursor: z.string().uuid().nullable(),
});

export const notificationTemplateSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid().nullable(),
  key: z.string().min(1).max(128),
  version: z.number().int().positive(),
  locale: z.string().min(2).max(10),
  subject: z.string().min(1).max(500),
  bodyHtml: z.string().min(1),
  bodyText: z.string().nullable(),
  variables: z.array(z.string()),
  isActive: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const notificationTemplateListSchema = z.object({
  data: z.array(notificationTemplateSchema),
  nextCursor: z.string().uuid().nullable(),
});

export const notificationTemplateListQuerySchema = cursorPaginationQuerySchema;

export const createNotificationTemplateSchema = z.object({
  key: z.string().min(1).max(128),
  locale: z.string().min(2).max(10).default('en'),
  subject: z.string().min(1).max(500),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional(),
  variables: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

export const updateNotificationTemplateSchema = z.object({
  subject: z.string().min(1).max(500).optional(),
  bodyHtml: z.string().min(1).optional(),
  bodyText: z.string().nullable().optional(),
  variables: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const resendNotificationResponseSchema = z.object({
  logId: z.string().uuid(),
  message: z.string(),
});

export const notificationJobPayloadSchema = z.object({
  logId: z.string().uuid(),
  to: z.string().email(),
  subject: z.string().min(1),
  html: z.string().min(1),
  text: z.string().optional(),
  replyTo: z.string().email().optional(),
  /** The name the email is sent under. The deployment's own when absent. */
  fromName: z.string().min(1).max(120).optional(),
  tags: z.array(z.string()).optional(),
  idempotencyKey: z.string().optional(),
});

export const NOTIFICATION_SEND_JOB_NAME = 'notification.send' as const;

export const REMINDER_SWEEP_JOB_NAME = 'notification.reminder_sweep' as const;

export const reminderSweepJobPayloadSchema = z.object({
  kind: z
    .enum([
      'review.reminder',
      'cameraready.reminder',
      'registration.early_bird_ending',
      'registration.deadline_reminder',
      'draft.reminder',
    ])
    .optional(),
  conferenceId: z.string().uuid().optional(),
});

export type NotificationStatus = z.infer<typeof notificationStatusSchema>;
export type NotificationLogDto = z.infer<typeof notificationLogSchema>;
export type NotificationLogListDto = z.infer<typeof notificationLogListSchema>;
export type NotificationTemplateDto = z.infer<typeof notificationTemplateSchema>;
export type CreateNotificationTemplateInput = z.infer<typeof createNotificationTemplateSchema>;
export type UpdateNotificationTemplateInput = z.infer<typeof updateNotificationTemplateSchema>;
export type NotificationJobPayload = z.infer<typeof notificationJobPayloadSchema>;
export type ReminderSweepJobPayload = z.infer<typeof reminderSweepJobPayloadSchema>;

/** Who a message from the people running a conference goes to (decision D22). */
export const messageAudienceSchema = z.enum(['AUTHORS', 'REVIEWERS']);
export type MessageAudience = z.infer<typeof messageAudienceSchema>;

export const messageRecipientsQuerySchema = z.object({ audience: messageAudienceSchema });

export const messageRecipientSchema = z.object({
  email: z.string().email(),
  name: z.string(),
  /** For an author, their papers; for a reviewer, nothing. */
  papers: z.array(z.string()),
});
export type MessageRecipient = z.infer<typeof messageRecipientSchema>;

export const messageRecipientsSchema = z.object({
  audience: messageAudienceSchema,
  data: z.array(messageRecipientSchema),
});

export const MESSAGE_RECIPIENT_LIMIT = 500;

export const sendMessageSchema = z.object({
  audience: messageAudienceSchema,
  /**
   * Only these people, each of whom must be in the audience. Omit to send to
   * everyone in it.
   */
  to: z.array(z.string().email()).min(1).max(MESSAGE_RECIPIENT_LIMIT).optional(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  /** Made once by the sender for this message, so sending it twice emails nobody twice. */
  requestId: z.string().uuid(),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const sendMessageResponseSchema = z.object({
  recipientCount: z.number().int().nonnegative(),
  /** Fewer than the recipients when an address is suppressed or was already sent this message. */
  queuedCount: z.number().int().nonnegative(),
  message: z.string(),
});
export type SendMessageResponse = z.infer<typeof sendMessageResponseSchema>;

/** The parts of an email an organisation may reword, as plain text. */
export const emailWordingPartsSchema = z.object({
  headline: z.string().trim().min(1).max(200),
  opening: z.array(z.string().trim().min(1).max(4000)).max(12),
  closing: z.array(z.string().trim().min(1).max(4000)).max(12),
  /** Null for an email that has no button. */
  buttonLabel: z.string().trim().min(1).max(60).nullable(),
});
export type EmailWordingPartsDto = z.infer<typeof emailWordingPartsSchema>;

export const emailWordingInputSchema = z.object({
  subject: z.string().trim().min(1).max(500),
  parts: emailWordingPartsSchema,
});
export type EmailWordingInput = z.infer<typeof emailWordingInputSchema>;

export const emailWordingSchema = z.object({
  key: z.string(),
  /** The names in double braces this email can fill in. */
  variables: z.array(z.string()),
  standard: emailWordingInputSchema,
  /** The organisation's own wording, when it was typed without HTML. */
  own: emailWordingInputSchema.nullable(),
  /** True when the organisation's wording in use was written as HTML and cannot be shown as parts. */
  ownIsHtml: z.boolean(),
  /** What the product adds around the parts. */
  fixed: z.object({
    details: z.array(z.string()),
    hasSteps: z.boolean(),
    hasButton: z.boolean(),
  }),
});
export type EmailWordingDto = z.infer<typeof emailWordingSchema>;

export const emailPreviewSchema = z.object({
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});
export type EmailPreviewDto = z.infer<typeof emailPreviewSchema>;
