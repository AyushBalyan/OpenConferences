import type { z } from 'zod';
import type { notificationTemplateSchema } from '@openconferences/schemas';

export type Template = z.infer<typeof notificationTemplateSchema>;

/** The wording in use for one kind of email, and whose it is. */
export interface EmailWording {
  key: string;
  /** The organisation's own active wording, when it has one. */
  own: Template | null;
  /** The product's standard wording, which is used when the organisation has none. */
  standard: Template | null;
}

function newest(rows: ReadonlyArray<Template>): Template | null {
  const active = rows.filter((row) => row.isActive);
  const pool = active.length > 0 ? active : [];
  return pool.reduce<Template | null>(
    (best, row) => (!best || row.version > best.version ? row : best),
    null,
  );
}

/**
 * Sorts every stored version into one entry per kind of email. The list from
 * the server holds old and inactive versions too, for both the product and
 * the organisation.
 */
export function wordings(rows: ReadonlyArray<Template>): EmailWording[] {
  const keys = [...new Set(rows.map((row) => row.key))].sort();
  return keys.map((key) => {
    const mine = rows.filter((row) => row.key === key);
    return {
      key,
      own: newest(mine.filter((row) => row.organizationId !== null)),
      standard: newest(mine.filter((row) => row.organizationId === null)),
    };
  });
}

/** The wording that is sent. */
export function inUse(wording: EmailWording): Template | null {
  return wording.own ?? wording.standard;
}

/** "review.thank_you" as "Review: thank you". */
export function emailName(key: string): string {
  const [group, ...rest] = key.split('.');
  const words = (text: string) => text.replace(/_/g, ' ');
  const first = words(group ?? key);
  const head = first.charAt(0).toUpperCase() + first.slice(1);
  return rest.length > 0 ? `${head}: ${words(rest.join(' '))}` : head;
}

/** The {{names}} used in a subject and body that are not among those the email can fill in. */
export function unknownVariables(text: string, allowed: ReadonlyArray<string>): string[] {
  const used = new Set<string>();
  for (const match of text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) used.add(match[1]!);
  return [...used].filter((name) => !allowed.includes(name));
}
