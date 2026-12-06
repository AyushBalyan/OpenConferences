"""Rewrites the API role's row-security rules so membership is checked once per
statement. Reads the current rules from the local perf database and writes the
migration, plus a JSON list of (table, policy, part, old, new) for checking."""
import json, re, subprocess, sys

PSQL = ['/opt/homebrew/opt/postgresql@17/bin/psql', '-q', '-At', '-h', '127.0.0.1', '-p', '55432',
        '-U', 'openconferences', '-d', 'perf_local_test']
rows = json.loads(subprocess.run(PSQL + ['-c', """
  select coalesce(json_agg(json_build_object('t', tablename, 'p', policyname, 'u', qual, 'c', with_check)
         order by tablename, policyname), '[]')
  from pg_policies where schemaname='public' and roles::text like '%openconferences_api%'"""],
  capture_output=True, text=True, check=True).stdout)

CONF = "(SELECT public.app_current_conference_id())"
ORG = "(SELECT public.app_current_org_id())"
USER = "(SELECT public.app_current_user_id())"
E = r'((?:[a-z]\.)?"conferenceId")'
O = r'((?:[a-z]\.)?"organizationId"|id)'

def in_conf(e):
    return (f"CASE WHEN {CONF} IS NOT NULL THEN (({e})::text = {CONF}) AND "
            f"(SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) "
            f"ELSE public.app_user_in_conference({e}) END")
def in_org(o):
    return (f"CASE WHEN {ORG} IS NOT NULL THEN (({o})::text = {ORG}) AND "
            f"(SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) "
            f"ELSE public.app_user_in_org({o}) END")
def org_matches(o):
    return f"({ORG} IS NULL OR ({o})::text = {ORG})"
def conf_matches(e):
    return f"({CONF} IS NULL OR ({e})::text = {CONF})"
READ_UPDATES = (f'(("conferenceId")::text = {CONF}) AND (("organizationId")::text = {ORG}) AND '
                f"(SELECT public.app_can_read_conference_updates(public.app_uuid_or_null(public.app_current_conference_id()), "
                f"public.app_uuid_or_null(public.app_current_org_id())))")

def rewrite(expr):
    if expr is None: return None
    s = re.sub(r'\s+', ' ', expr)
    # conference membership bound to the conference in context
    s = re.sub(rf'app_conference_context_matches\({E}\) AND app_org_context_matches\({O}\) AND app_user_in_conference\(\1\)',
               lambda m: f"{in_conf(m.group(1))} AND {org_matches(m.group(2))}", s)
    s = re.sub(rf'app_conference_context_matches\({E}\) AND app_user_in_conference\(\1\)',
               lambda m: in_conf(m.group(1)), s)
    # organisation membership bound to the organisation in context
    s = re.sub(rf'app_user_in_org\({O}\) AND app_org_context_matches\(\1\)', lambda m: in_org(m.group(1)), s)
    # the two context checks standing alone
    s = re.sub(rf'app_conference_context_matches\({E}\)', lambda m: conf_matches(m.group(1)), s)
    s = re.sub(rf'app_org_context_matches\({O}\)', lambda m: org_matches(m.group(1)), s)
    # conference updates: the function already requires both ids to be the ones in context
    s = s.replace('app_can_read_conference_updates("conferenceId", "organizationId")', f"({READ_UPDATES})")
    # functions without arguments are the same for every row
    s = re.sub(r'(?<![.\w])app_current_user_id\(\)', USER, s)
    s = re.sub(r'(?<![.\w])app_is_platform_admin\(\)', "(SELECT public.app_is_platform_admin())", s)
    # whatever is left keeps its meaning; only its schema is spelled out
    s = re.sub(r'(?<![.\w])(app_[a-z_]+)\(', r'public.\1(', s)
    return s

def norm(expr):
    return None if expr is None else re.sub(r'(?<![.\w])(app_[a-z_]+)\(', r'public.\1(', re.sub(r'\s+', ' ', expr))

pairs, sql = [], []
for r in rows:
    nu, nc = rewrite(r['u']), rewrite(r['c'])
    if nu == norm(r['u']) and nc == norm(r['c']): continue
    stmt = f'ALTER POLICY {r["p"]} ON public."{r["t"]}"'
    if nu is not None: stmt += f"\n  USING ({nu})"
    if nc is not None: stmt += f"\n  WITH CHECK ({nc})"
    sql.append(stmt + ';')
    for part, old, new in (('using', r['u'], nu), ('check', r['c'], nc)):
        if old is not None and norm(old) != new:
            pairs.append({'table': r['t'], 'policy': r['p'], 'part': part, 'old': norm(old), 'new': new})

out = sys.argv[1]
open(out + '/rls-pairs.json', 'w').write(json.dumps(pairs, indent=1))
open(out + '/rls-migration.sql', 'w').write('\n\n'.join(sql) + '\n')
print(len(sql), 'policies rewritten on', len({p['table'] for p in pairs}), 'tables;', len(pairs), 'expressions;',
      len(rows) - len(sql), 'left as they are')
left = sorted({r['t'] for r in rows} - {p['table'] for p in pairs})
print('tables with no rewritten rule:', ', '.join(left))
