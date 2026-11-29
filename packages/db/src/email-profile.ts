import type { Prisma } from '@prisma/client';
import { effectiveLocaleSettings } from '@openconferences/schemas';
import type { EmailPlace } from './email-render.js';

/** Who an email is from and where its reader is, for one conference or organisation. */
export type EmailProfile = EmailPlace & {
  /** Where questions go: the conference's address, else the organisation's. */
  contactEmail: string | null;
  /** The name the email is sent under: the organisation's sender name. */
  senderName: string | null;
};

const EMPTY: EmailProfile = { contactEmail: null, senderName: null, timeZone: null, locale: null };

/**
 * Reads the profile fields that shape an email. The API and the worker both
 * use it, so the two cannot disagree. Anything not set is null, and callers
 * fall back to the deployment's own values, which is what every email used
 * before profiles existed.
 */
export async function loadEmailProfile(
  tx: Pick<Prisma.TransactionClient, 'conference' | 'organization'>,
  ids: { organizationId?: string | null; conferenceId?: string | null },
): Promise<EmailProfile> {
  if (ids.conferenceId) {
    const conference = await tx.conference.findFirst({
      where: { id: ids.conferenceId },
      select: {
        contactEmail: true,
        timeZone: true,
        locale: true,
        organization: {
          select: { contactEmail: true, senderName: true, timeZone: true, locale: true },
        },
      },
    });
    if (conference) {
      const place = effectiveLocaleSettings(conference, conference.organization);
      return {
        contactEmail: conference.contactEmail ?? conference.organization.contactEmail ?? null,
        senderName: conference.organization.senderName ?? null,
        timeZone: place.timeZone,
        locale: place.locale,
      };
    }
  }
  if (ids.organizationId) {
    const organization = await tx.organization.findFirst({
      where: { id: ids.organizationId },
      select: { contactEmail: true, senderName: true, timeZone: true, locale: true },
    });
    if (organization) {
      return {
        contactEmail: organization.contactEmail ?? null,
        senderName: organization.senderName ?? null,
        timeZone: organization.timeZone,
        locale: organization.locale,
      };
    }
  }
  return EMPTY;
}
