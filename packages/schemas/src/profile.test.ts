import { describe, expect, it } from 'vitest';
import {
  conferenceProfileSchema,
  effectiveLocaleSettings,
  isValidLocale,
  isValidTimeZone,
  organizationProfileSchema,
} from './profile.js';

describe('profile schemas', () => {
  it('accepts known time zones and refuses unknown ones', () => {
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Europe/Lisbon')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('accepts well-formed locales and refuses malformed ones', () => {
    expect(isValidLocale('en')).toBe(true);
    expect(isValidLocale('pt-BR')).toBe(true);
    expect(isValidLocale('not a locale')).toBe(false);
  });

  it('lets every optional part of an organisation profile be empty', () => {
    const parsed = organizationProfileSchema.parse({
      legalName: null,
      address: null,
      taxNumber: null,
      timeZone: 'UTC',
      locale: 'en',
      contactEmail: null,
      senderName: null,
    });
    expect(parsed.timeZone).toBe('UTC');
  });

  it('refuses a contact address that is not an email address', () => {
    const result = organizationProfileSchema.shape.contactEmail.safeParse('not-an-address');
    expect(result.success).toBe(false);
  });

  it('refuses a website that is not a web address', () => {
    const shape = conferenceProfileSchema.shape;
    expect(shape.websiteUrl.safeParse('https://conference.example').success).toBe(true);
    expect(shape.websiteUrl.safeParse('ftp://conference.example').success).toBe(false);
    expect(shape.websiteUrl.safeParse('conference.example').success).toBe(false);
  });

  it('refuses an invoice prefix with spaces or symbols', () => {
    const shape = conferenceProfileSchema.shape;
    expect(shape.invoicePrefix.safeParse('EXAMPLE-27').success).toBe(true);
    expect(shape.invoicePrefix.safeParse('EX 27').success).toBe(false);
    expect(shape.invoicePrefix.safeParse('-EX').success).toBe(false);
  });

  it('inherits the time zone and locale from the organisation when the conference sets none', () => {
    const organization = { timeZone: 'Europe/Lisbon', locale: 'pt-PT' };
    expect(effectiveLocaleSettings({ timeZone: null, locale: null }, organization)).toEqual(
      organization,
    );
    expect(effectiveLocaleSettings({ timeZone: 'UTC', locale: null }, organization)).toEqual({
      timeZone: 'UTC',
      locale: 'pt-PT',
    });
  });
});
