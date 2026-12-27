import { getConfig } from '@openconferences/config/env';
import {
  openInvitationMail,
  isProtectedInvitationMail,
  withMailDisclaimer,
  withTenantContext,
} from '@openconferences/db';
import type { NotificationJobPayload } from '@openconferences/schemas';
import { formatMailError } from './mail-error.js';
import { createMailerAdapter } from './mailer.js';

const mailer = createMailerAdapter();

export async function processNotificationJob(payload: NotificationJobPayload): Promise<void> {
  const delivery = await withTenantContext({}, async (tx) => {
    const [result] = await tx.$queryRaw<
      { closed: boolean; conferenceName: string | null; contactEmail: string | null }[]
    >`
SELECT c.name AS "conferenceName",
  COALESCE(NULLIF(trim(c."contactEmail"), ''), NULLIF(trim(o."contactEmail"), '')) AS "contactEmail",
  (c.status IN ('COMPLETED','ARCHIVED') OR c."deletedAt" IS NOT NULL)
AND n."templateKey" IN ('reviewer.invitation','assignment.notified','review.reminder','reviewer.reminder_digest','cameraready.reminder','registration.early_bird_ending','registration.deadline_reminder','draft.reminder') AS closed
FROM notification_logs n LEFT JOIN conferences c ON c.id=n."conferenceId"
LEFT JOIN organizations o ON o.id=COALESCE(c."organizationId", n."organizationId")
WHERE n.id=${payload.logId}::uuid`;
    if (!result) throw new Error('Notification log not found');
    if (!result.closed) {
      // Resolve at delivery so retries, resends and older jobs use the current conference.
      const name = result.conferenceName ?? payload.fromName ?? '';
      const contactEmail = result.contactEmail || getConfig().mail.contactEmail || '';
      return {
        contactEmail,
        replyTo: result.conferenceName ? contactEmail || undefined : payload.replyTo,
        fromName:
          name
            .replace(/[\r\n<>]+/g, ' ')
            .trim()
            .slice(0, 120) || 'FresiCMT',
      };
    }
    await tx.notificationLog.updateMany({
      where: { id: payload.logId, status: 'QUEUED' },
      data: { status: 'FAILED', error: 'Suppressed because conference closed' },
    });
    return null;
  });
  if (!delivery) return;
  try {
    const result = await mailer.send({
      to: payload.to,
      subject: payload.subject,
      html: withMailDisclaimer(
        openInvitationMail(payload.html, getConfig().auth.secret),
        'html',
        delivery.contactEmail,
      ),
      text: payload.text
        ? withMailDisclaimer(
            openInvitationMail(payload.text, getConfig().auth.secret),
            'text',
            delivery.contactEmail,
          )
        : undefined,
      replyTo: delivery.replyTo,
      fromName: delivery.fromName,
      tags: payload.tags,
    });

    await withTenantContext({}, async (tx) =>
      tx.notificationLog.update({
        where: { id: payload.logId },
        data: {
          status: 'SENT',
          providerMessageId: result.providerMessageId ?? null,
          sentAt: new Date(),
          error: null,
        },
      }),
    );
  } catch (err) {
    const protectedMail = isProtectedInvitationMail(payload.html);
    const message = protectedMail ? 'Invitation email delivery failed' : formatMailError(err);

    await withTenantContext({}, async (tx) =>
      tx.notificationLog.update({
        where: { id: payload.logId },
        data: {
          status: 'FAILED',
          error: message,
        },
      }),
    );

    if (protectedMail) throw new Error(message);
    throw err;
  }
}
