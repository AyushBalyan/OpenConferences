import type { NotificationTemplate, Prisma } from '@prisma/client';

export type TemplateLookup = {
  key: string;
  organizationId?: string | null;
  conferenceId?: string | null;
};

export type ResolvedTemplate =
  | {
      status: 'found';
      template: NotificationTemplate;
      level: 'conference' | 'organization' | 'platform';
    }
  /** The conference or organisation has switched this email off. Send nothing. */
  | { status: 'switched_off'; level: 'conference' | 'organization' }
  | { status: 'missing' };

/**
 * The one way to find the email template to send. The API and the worker
 * both use it, so they cannot disagree.
 *
 * The most specific level that has the template wins: the conference, then
 * its organisation, then the platform. Within a level, the newest active
 * version. If that row is switched off, the email is not sent at all; it
 * does not fall back to a less specific level.
 */
export async function resolveNotificationTemplate(
  tx: Pick<Prisma.TransactionClient, 'notificationTemplate'>,
  lookup: TemplateLookup,
): Promise<ResolvedTemplate> {
  const levels: Prisma.NotificationTemplateWhereInput[] = [
    { organizationId: null, conferenceId: null },
  ];
  if (lookup.organizationId) {
    levels.push({ organizationId: lookup.organizationId, conferenceId: null });
    if (lookup.conferenceId) {
      levels.push({ organizationId: lookup.organizationId, conferenceId: lookup.conferenceId });
    }
  }

  const rows = await tx.notificationTemplate.findMany({
    where: { key: lookup.key, isActive: true, OR: levels },
    orderBy: { version: 'desc' },
  });

  const pick = (match: (row: NotificationTemplate) => boolean) => rows.find(match);
  const conference = lookup.conferenceId
    ? pick((row) => row.conferenceId === lookup.conferenceId)
    : undefined;
  const organization = lookup.organizationId
    ? pick((row) => row.organizationId === lookup.organizationId && row.conferenceId === null)
    : undefined;
  const platform = pick((row) => row.organizationId === null && row.conferenceId === null);

  if (conference) {
    return conference.enabled
      ? { status: 'found', template: conference, level: 'conference' }
      : { status: 'switched_off', level: 'conference' };
  }
  if (organization) {
    return organization.enabled
      ? { status: 'found', template: organization, level: 'organization' }
      : { status: 'switched_off', level: 'organization' };
  }
  if (platform) return { status: 'found', template: platform, level: 'platform' };
  return { status: 'missing' };
}
