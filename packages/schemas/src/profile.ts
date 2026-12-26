import { z } from 'zod';

/** What an organisation or conference falls back to when nothing is set. */
export const DEFAULT_TIME_ZONE = 'UTC';
export const DEFAULT_LOCALE = 'en';

/** True for a time zone name the runtime knows, such as "UTC" or "Europe/Lisbon". */
export function isValidTimeZone(value: string): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** True for a well-formed language tag, such as "en" or "pt-BR". */
export function isValidLocale(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z.string().min(1).max(64).refine(isValidTimeZone, {
  message: 'Unknown time zone',
});

export const localeSchema = z.string().min(2).max(35).refine(isValidLocale, {
  message: 'Unknown locale',
});

export const contactEmailSchema = z.string().email().max(254);

export const websiteUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value), {
    message: 'Must start with http:// or https://',
  });

export const invoicePrefixSchema = z
  .string()
  .min(1)
  .max(24)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, 'Letters, digits and hyphens only');

/**
 * Who the organisation is. Printed on invoices and used as the sender of
 * email, and the source of the time zone and locale a conference inherits.
 */
export const organizationProfileSchema = z.object({
  legalName: z.string().min(1).max(255).nullable(),
  address: z.string().min(1).max(1000).nullable(),
  taxNumber: z.string().min(1).max(64).nullable(),
  timeZone: timeZoneSchema,
  locale: localeSchema,
  contactEmail: contactEmailSchema.nullable(),
  senderName: z.string().min(1).max(120).nullable(),
});

export type OrganizationProfile = z.infer<typeof organizationProfileSchema>;

/**
 * What a conference sets for itself. A time zone or locale left empty is
 * inherited from the organisation.
 */
export const conferenceProfileSchema = z.object({
  contactEmail: contactEmailSchema.nullable(),
  websiteUrl: websiteUrlSchema.nullable(),
  timeZone: timeZoneSchema.nullable(),
  locale: localeSchema.nullable(),
  invoicePrefix: invoicePrefixSchema.nullable(),
});

export type ConferenceProfile = z.infer<typeof conferenceProfileSchema>;

/** The time zone and locale a conference really uses, after inheriting. */
export function effectiveLocaleSettings(
  conference: { timeZone: string | null; locale: string | null },
  organization: { timeZone: string; locale: string },
): { timeZone: string; locale: string } {
  return {
    timeZone: conference.timeZone ?? organization.timeZone,
    locale: conference.locale ?? organization.locale,
  };
}
