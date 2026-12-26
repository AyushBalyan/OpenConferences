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
  const suppressed = await withTenantContext({}, async (tx) => {
    const [result] = await tx.$queryRaw<{ closed: boolean }[]>`
SELECT EXISTS(SELECT 1 FROM notification_logs n JOIN conferences c ON c.id=n."conferenceId"
WHERE n.id=${payload.logId}::uuid AND (c.status IN ('COMPLETED','ARCHIVED') OR c."deletedAt" IS NOT NULL)
AND n."templateKey" IN ('reviewer.invitation','assignment.notified','review.reminder','reviewer.reminder_digest','cameraready.reminder','registration.early_bird_ending','registration.deadline_reminder','draft.reminder')) AS closed`;
    if (!result?.closed) return false;
    await tx.notificationLog.updateMany({
      where: { id: payload.logId, status: 'QUEUED' },
      data: { status: 'FAILED', error: 'Suppressed because conference closed' },
    });
    return true;
  });
  if (suppressed) return;
  try {
    const result = await mailer.send({
      to: payload.to,
      subject: payload.subject,
      html: withMailDisclaimer(
        openInvitationMail(payload.html, getConfig().auth.secret),
        'html',
        getConfig().mail.contactEmail,
      ),
      text: payload.text
        ? withMailDisclaimer(
            openInvitationMail(payload.text, getConfig().auth.secret),
            'text',
            getConfig().mail.contactEmail,
          )
        : undefined,
      replyTo: payload.replyTo,
      fromName: payload.fromName,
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
