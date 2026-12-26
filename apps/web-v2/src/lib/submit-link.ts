import { publicSubmitLinkSchema, type PublicSubmitLink } from '@openconferences/schemas';
import { apiBaseUrl } from './api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSubmitToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export type SubmitLinkResult =
  { ok: true; link: PublicSubmitLink } | { ok: false; reason: 'invalid' | 'unavailable' };

/**
 * Reads what the public submit page may show for one submit link. This is the
 * only request the app makes on behalf of someone who is not signed in.
 */
export async function readSubmitLink(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SubmitLinkResult> {
  if (!isSubmitToken(token)) return { ok: false, reason: 'invalid' };
  try {
    const response = await fetchImpl(`${apiBaseUrl}/conferences/submit-link/public`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const link = publicSubmitLinkSchema.parse(await response.json());
    return link.state === 'INVALID' ? { ok: false, reason: 'invalid' } : { ok: true, link };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** A date as the conference would write it, such as "30 September 2027". */
export function formatDay(iso: string | null, timeZone: string | null): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: timeZone ?? 'UTC',
    }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(iso),
    );
  }
}

/** Only a web address may be linked; anything else from the API is shown as nothing. */
export function safeWebsite(url: string | null): { href: string; label: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { href: parsed.toString(), label: parsed.host.replace(/^www\./, '') };
  } catch {
    return null;
  }
}

/** Keep the cut-off unambiguous when the author's device is in a different zone. */
export function formatDeadline(iso: string | null, zone: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'shortOffset',
    }).format(date);
  try {
    return format(zone ?? 'UTC');
  } catch {
    return format('UTC');
  }
}
