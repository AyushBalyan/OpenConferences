import { vi } from 'vitest';
import * as db from '@openconferences/db';

/**
 * Runs `fn` with every tenant transaction switched to the restricted database
 * role the API uses in production.
 *
 * The integration tests connect as the database owner, which bypasses
 * row-level security. Without this, a test proves nothing about the access
 * rules. Use it around any request whose result depends on them.
 */
export async function asApiRole<T>(fn: () => Promise<T>): Promise<T> {
  const original = db.withTenantContext;
  const spy = vi.spyOn(db, 'withTenantContext').mockImplementation((context, callback, options) =>
    original(
      context,
      async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE openconferences_api');
        return callback(tx);
      },
      options,
    ),
  );
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}
