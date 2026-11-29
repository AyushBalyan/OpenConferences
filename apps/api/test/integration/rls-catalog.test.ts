import { describe, expect, it } from 'vitest';
import { prisma } from '@openconferences/db';

/**
 * Every table must be protected by row-level security, and must say who may
 * use it. Both application roles are granted every table by default, so a new
 * table without rules would be open to anyone who can reach the database.
 *
 * A table may be closed to a role on purpose. Those are listed here, so
 * closing one is a decision somebody wrote down and not an oversight.
 */

/** Neither application role may touch these. */
const CLOSED_TO_BOTH = new Set(['_prisma_migrations']);

/** The background worker has no business reading these. */
const CLOSED_TO_WORKER = new Set([
  'accounts',
  'sessions',
  'two_factors',
  'verifications',
  'api_integration_mutations',
  'api_integration_reviewer_references',
  'conference_updates',
  'inbox_read_states',
]);

type TableRules = {
  table: string;
  enabled: boolean;
  forced: boolean;
  apiPolicies: number;
  workerPolicies: number;
};

async function loadTableRules(): Promise<TableRules[]> {
  return prisma.$queryRaw<TableRules[]>`
    SELECT
      c.relname::text AS "table",
      c.relrowsecurity AS "enabled",
      c.relforcerowsecurity AS "forced",
      count(p.policyname) FILTER (
        WHERE 'openconferences_api' = ANY (p.roles) OR 'public' = ANY (p.roles)
      )::int AS "apiPolicies",
      count(p.policyname) FILTER (
        WHERE 'openconferences_worker' = ANY (p.roles) OR 'public' = ANY (p.roles)
      )::int AS "workerPolicies"
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
    ORDER BY c.relname
  `;
}

describe('Row-level security on every table', () => {
  it('is switched on and forced for every table', async () => {
    const tables = await loadTableRules();
    expect(tables.length).toBeGreaterThan(40);

    const unprotected = tables.filter((t) => !t.enabled || !t.forced).map((t) => t.table);
    expect(
      unprotected,
      'These tables need ENABLE and FORCE ROW LEVEL SECURITY in their migration',
    ).toEqual([]);
  });

  it('gives the API role a rule on every table it is meant to use', async () => {
    const tables = await loadTableRules();
    const missing = tables
      .filter((t) => t.apiPolicies === 0 && !CLOSED_TO_BOTH.has(t.table))
      .map((t) => t.table);

    expect(
      missing,
      'These tables have no policy for openconferences_api. Add one, or list the table as closed in this test',
    ).toEqual([]);
  });

  it('gives the worker role a rule on every table it is meant to use', async () => {
    const tables = await loadTableRules();
    const missing = tables
      .filter(
        (t) =>
          t.workerPolicies === 0 && !CLOSED_TO_BOTH.has(t.table) && !CLOSED_TO_WORKER.has(t.table),
      )
      .map((t) => t.table);

    expect(
      missing,
      'These tables have no policy for openconferences_worker. Add one, or list the table as closed in this test',
    ).toEqual([]);
  });

  it('lists as closed only tables that exist and really are closed', async () => {
    const tables = await loadTableRules();
    const byName = new Map(tables.map((t) => [t.table, t]));

    const stale = [...CLOSED_TO_BOTH, ...CLOSED_TO_WORKER].filter((name) => {
      const rules = byName.get(name);
      if (!rules) return true;
      if (CLOSED_TO_BOTH.has(name)) return rules.apiPolicies > 0 || rules.workerPolicies > 0;
      return rules.workerPolicies > 0;
    });

    expect(stale, 'Remove these from the closed lists: they are gone or now have a policy').toEqual(
      [],
    );
  });
});
