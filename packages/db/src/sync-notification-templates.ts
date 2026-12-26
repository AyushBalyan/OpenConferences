import { generateId } from './id.js';
import { PLATFORM_NOTIFICATION_TEMPLATES } from './notification-templates.js';
import type { PrismaClient } from '@prisma/client';

type DbClient = Pick<PrismaClient, 'notificationTemplate'>;

/**
 * The version the platform templates in `notification-templates.ts` are
 * stored as. Raise it with every change to their wording, together with a
 * migration that writes the new version (see 20261129210000_neutral_email_wording).
 * A migration may write only the emails that changed; the others stay at the
 * version they were last written as.
 */
export const PLATFORM_TEMPLATE_VERSION = 4;

/** Upsert platform default notification templates (current version, active). */
export async function syncPlatformNotificationTemplates(client: DbClient): Promise<void> {
  for (const template of PLATFORM_NOTIFICATION_TEMPLATES) {
    await client.notificationTemplate.updateMany({
      where: { organizationId: null, conferenceId: null, key: template.key },
      data: { isActive: false },
    });

    const existing = await client.notificationTemplate.findFirst({
      where: {
        organizationId: null,
        conferenceId: null,
        key: template.key,
        version: PLATFORM_TEMPLATE_VERSION,
      },
    });

    if (existing) {
      await client.notificationTemplate.update({
        where: { id: existing.id },
        data: {
          subject: template.subject,
          bodyHtml: template.bodyHtml,
          bodyText: template.bodyText,
          variables: template.variables,
          isActive: true,
        },
      });
      continue;
    }

    await client.notificationTemplate.create({
      data: {
        id: generateId(),
        organizationId: null,
        key: template.key,
        version: PLATFORM_TEMPLATE_VERSION,
        locale: 'en',
        subject: template.subject,
        bodyHtml: template.bodyHtml,
        bodyText: template.bodyText,
        variables: template.variables,
        isActive: true,
      },
    });
  }
}
