"""Differential check: for every rewritten rule, every row and many contexts,
the old expression and the new one must give the same answer. Run as owner, so
the expressions are evaluated on every row whatever the rules say."""
import json, subprocess, sys, itertools, time
db = sys.argv[1]
PSQL = ['/opt/homebrew/opt/postgresql@17/bin/psql', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', '55432', '-U', 'openconferences', '-d', db]
q = lambda sql: subprocess.run(PSQL + ['-c', sql], capture_output=True, text=True, check=True).stdout.split()
pairs = json.load(open(sys.argv[2]))

helper = """CREATE OR REPLACE FUNCTION public.app_uuid_or_null(value text) RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT CASE WHEN value ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN value::uuid END; $f$;"""

# People: one of each role that exists, an organisation admin and a platform admin if any, a stranger, nobody, nonsense.
users = []
for role in ('ORGANIZER', 'CHAIR', 'REVIEWER', 'AUTHOR', 'ORG_ADMIN', 'PLATFORM_ADMIN'):
    users += q(f"""select m."userId" from memberships m join role_grants g on g."membershipId"=m.id where g.role='{role}' order by m."createdAt" desc limit 2""")
users = list(dict.fromkeys(users))[:int(sys.argv[5]) if len(sys.argv) > 5 else 99] + ['44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '', 'not-a-uuid']
confs = q('select id from (select c.id, count(p.id) n from conferences c left join papers p on p."conferenceId"=c.id group by c.id order by n desc limit 3) x')
orgs = q(f"""select distinct "organizationId" from conferences where id in ({','.join("'"+c+"'" for c in confs)})""")
conf_ctx = confs + ['', '22222222-2222-4222-8222-222222222222', 'not-a-uuid', confs[0].upper()]
org_ctx = orgs[:2] + ['', '33333333-3333-4333-8333-333333333333', orgs[0].upper()]
contexts = list(itertools.product(users, conf_ctx, org_ctx))
SAMPLE = int(sys.argv[4]) if len(sys.argv) > 4 else 0
COLS = {}
for line in subprocess.run(PSQL + ['-c', "select table_name||'|'||string_agg(column_name, ',') from information_schema.columns where table_schema='public' group by table_name"], capture_output=True, text=True, check=True).stdout.split():
    name, cols = line.split('|'); COLS[name] = cols.split(',')
def source(table):
    # Half the sample from the conferences or organisations used as context, so that
    # the "this row is in the context" branch is exercised; half from anywhere.
    if not SAMPLE: return f'public."{table}"'
    cols = COLS.get(table, [])
    near = ('"conferenceId"::text IN (' + ','.join("'" + c + "'" for c in confs) + ')' if 'conferenceId' in cols
            else '"organizationId"::text IN (' + ','.join("'" + o + "'" for o in orgs) + ')' if 'organizationId' in cols
            else 'true')
    return (f'(SELECT * FROM ((SELECT * FROM public."{table}" WHERE {near} ORDER BY md5(ctid::text) LIMIT {SAMPLE // 2}) '
            f'UNION (SELECT * FROM public."{table}" ORDER BY md5(ctid::text) LIMIT {SAMPLE // 2})) s) AS "{table}"')
print(f'{db}: {len(users)} people x {len(conf_ctx)} conference contexts x {len(org_ctx)} organisation contexts = {len(contexts)} contexts, {len(pairs)} expressions', flush=True)

SAMPLE = int(sys.argv[4]) if len(sys.argv) > 4 else 0

# Someone who holds a role across a whole organisation, and a platform admin, exist only for this check.
setup = """
INSERT INTO public.users (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES
  ('44444444-4444-4444-8444-444444444444', 'Check Org Admin', 'check-org-admin@example.org', true, now(), now()),
  ('55555555-5555-4555-8555-555555555555', 'Check Platform Admin', 'check-platform-admin@example.org', true, now(), now());
INSERT INTO public.memberships (id, "userId", "organizationId", scope) VALUES
  ('44444444-4444-4444-8444-4444444444a1', '44444444-4444-4444-8444-444444444444', '%s', 'ORGANIZATION'),
  ('55555555-5555-4555-8555-5555555555a1', '55555555-5555-4555-8555-555555555555', '%s', 'ORGANIZATION');
INSERT INTO public.role_grants (id, "membershipId", role) VALUES
  ('44444444-4444-4444-8444-4444444444b1', '44444444-4444-4444-8444-4444444444a1', 'ORG_ADMIN'),
  ('55555555-5555-4555-8555-5555555555b1', '55555555-5555-4555-8555-5555555555a1', 'PLATFORM_ADMIN');
""" % (orgs[0], orgs[0])
lines = ['BEGIN;', helper, setup]
for ci, (u, c, o) in enumerate(contexts):
    lines.append(f"SELECT set_config('app.current_user_id','{u}',true), set_config('app.current_conference_id','{c}',true), set_config('app.current_org_id','{o}',true) \\gset x_")
    for pi, p in enumerate(pairs):
        lines.append(f"""SELECT 'DIFF', {ci}, {pi}, n FROM (SELECT count(*) n FROM {source(p['table'])} WHERE coalesce(({p['old']}), false) IS DISTINCT FROM coalesce(({p['new']}), false)) d WHERE n > 0;""")
lines += ["SELECT 'ROWS', sum(n) FROM (" + ' UNION ALL '.join(f"""SELECT count(*) n FROM public."{t}" """ for t in sorted({p['table'] for p in pairs})) + ") s;", 'ROLLBACK;']
open(sys.argv[3], 'w').write('\n'.join(lines))
started = time.time()
out = subprocess.run(PSQL + ['-f', sys.argv[3]], capture_output=True, text=True)
diffs = [l for l in out.stdout.splitlines() if l.startswith('DIFF')]
print('rows in the tables checked:', [l for l in out.stdout.splitlines() if l.startswith('ROWS')])
print(f'comparisons: {len(contexts) * len(pairs)}; differences: {len(diffs)}; took {time.time() - started:.0f}s; exit {out.returncode}')
if out.returncode: print(out.stderr[-1500:])
for l in diffs[:15]:
    _, ci, pi, n = l.split('|'); p = pairs[int(pi)]
    print('  ', n, 'rows differ:', p['table'], p['policy'], p['part'], 'context', contexts[int(ci)])
