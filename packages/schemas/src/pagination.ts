import { z } from 'zod';

/** Parses boolean query params where "false" must not become true (z.coerce.boolean bug). */
export const queryBooleanSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (typeof value === 'boolean') return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    return Boolean(value);
  });

/**
 * The most rows one page of a list may hold. A screen that needs a whole list
 * asks for it in pages of this size, so a conference of a few hundred papers
 * comes in one request and not several in a row.
 */
export const MAX_PAGE_LIMIT = 500;

export const cursorPaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).optional(),
  cursor: z.string().uuid().optional(),
});

export type CursorPaginationQuery = z.infer<typeof cursorPaginationQuerySchema>;

export function paginatedListSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    nextCursor: z.string().uuid().nullable(),
  });
}
