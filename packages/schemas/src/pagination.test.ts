import { describe, expect, it } from 'vitest';
import { cursorPaginationQuerySchema, MAX_PAGE_LIMIT } from './pagination.js';

describe('cursorPaginationQuerySchema', () => {
  it('takes a page of up to the most rows allowed, as text or as a number', () => {
    expect(cursorPaginationQuerySchema.parse({ limit: String(MAX_PAGE_LIMIT) }).limit).toBe(500);
    expect(cursorPaginationQuerySchema.parse({ limit: 100 }).limit).toBe(100);
    expect(cursorPaginationQuerySchema.parse({}).limit).toBeUndefined();
  });

  it('refuses more than that, and less than one', () => {
    expect(cursorPaginationQuerySchema.safeParse({ limit: MAX_PAGE_LIMIT + 1 }).success).toBe(
      false,
    );
    expect(cursorPaginationQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
  });
});
