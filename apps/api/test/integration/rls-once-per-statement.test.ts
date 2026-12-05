import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { prisma } from '@openconferences/db';

/**
 * The API's row-security rules were rewritten so that membership is checked
 * once per statement (migration 20261205090000). This holds them to what they
 * meant before: for every rewritten rule, the rule as it stands in the
 * database now and the original per-row rule must give the same answer, row
 * by row, whoever is asking and whatever is in context.
 *
 * It runs as the owner, so both expressions are evaluated on every sampled row
 * whatever the rules themselves allow. A rule that is changed on purpose later
 * needs its entry in rls-original-rules.json changed with it.
 */
interface OriginalRule {
  table: string;
  policy: string;
  part: 'using' | 'check';
  original: string;
}

const ORIGINALS = JSON.parse(
  readFileSync(fileURLToPath(new URL('./rls-original-rules.json', import.meta.url)), 'utf8'),
) as OriginalRule[];

const ROWS_PER_TABLE = 20;
const STRANGER = '11111111-1111-4111-8111-111111111111';
const NOWHERE = '22222222-2222-4222-8222-222222222222';

describe('row-security rules checked once per statement', () => {
  it('covers the rules the migration rewrote', () => {
    expect(ORIGINALS.length).toBe(89);
  });

  it('mean what the per-row rules meant, for every sampled row and context', async () => {
    const differences = await prisma.$transaction(
      async (tx) => {
        const live = await tx.$queryRaw<
          Array<{
            tablename: string;
            policyname: string;
            qual: string | null;
            with_check: string | null;
          }>
        >`SELECT tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public'`;
        const liveOf = (rule: OriginalRule) => {
          const found = live.find(
            (row) => row.tablename === rule.table && row.policyname === rule.policy,
          );
          return rule.part === 'using' ? found?.qual : found?.with_check;
        };

        // People and places that exist, plus a stranger, nobody, nowhere and nonsense.
        const members = await tx.$queryRaw<
          Array<{ userId: string; conferenceId: string | null; organizationId: string }>
        >`SELECT DISTINCT ON (g.role) m."userId", m."conferenceId", m."organizationId"
          FROM public.memberships m JOIN public.role_grants g ON g."membershipId" = m.id
          ORDER BY g.role, m."createdAt" DESC`;
        // Two people who hold a role somewhere keep the run short; the full sweep over every
        // role, table and row is infra/perf/rls-rewrite/check.py.
        const people = [...new Set(members.map((row) => row.userId))]
          .slice(0, 2)
          .concat(STRANGER, '');
        const conferences = [
          ...new Set(members.flatMap((row) => (row.conferenceId ? [row.conferenceId] : []))),
        ].slice(0, 1);
        const organisations = [...new Set(members.map((row) => row.organizationId))].slice(0, 1);
        const conferenceContexts = [...conferences, '', NOWHERE, 'not-a-uuid'];
        const organisationContexts = [...organisations, ''];

        const found: string[] = [];
        for (const person of people) {
          for (const conference of conferenceContexts) {
            for (const organisation of organisationContexts) {
              await tx.$executeRaw`
                SELECT set_config('app.current_user_id', ${person}, true),
                       set_config('app.current_conference_id', ${conference}, true),
                       set_config('app.current_org_id', ${organisation}, true)`;
              for (const rule of ORIGINALS) {
                const now = liveOf(rule);
                if (!now) {
                  found.push(`${rule.table}.${rule.policy} (${rule.part}) is missing`);
                  continue;
                }
                const [{ n }] = await tx.$queryRawUnsafe<Array<{ n: bigint }>>(
                  `SELECT count(*) AS n
                   FROM (SELECT * FROM public."${rule.table}" ORDER BY md5(ctid::text) LIMIT ${ROWS_PER_TABLE}) AS "${rule.table}"
                   WHERE coalesce((${rule.original}), false) IS DISTINCT FROM coalesce((${now}), false)`,
                );
                if (n > 0n) {
                  found.push(
                    `${rule.table}.${rule.policy} (${rule.part}): ${n} rows differ for ` +
                      `person=${person || 'nobody'} conference=${conference || 'none'} organisation=${organisation || 'none'}`,
                  );
                }
              }
            }
          }
        }
        return found;
      },
      { timeout: 110_000, maxWait: 10_000 },
    );

    expect(differences).toEqual([]);
  }, 120_000);
});
