-- Times the statements behind the slow calls, as the API's own database role
-- with the organiser's context set, on the local production-sized database.
-- Run with: infra/perf/local-perf-db.sh explain
\set org '00000000-0000-4000-8000-0000000000a1'
\set conf '00000000-0000-4000-8000-0000000000c1'
\set usr '00000000-0000-4000-8000-0000000000e1'
\pset pager off
\timing on
SET track_functions = 'all';

BEGIN;
SET LOCAL ROLE openconferences_api;
SELECT set_config('app.current_user_id', :'usr', true),
       set_config('app.current_org_id', :'org', true),
       set_config('app.current_conference_id', :'conf', true) \gset ignored_

\echo
\echo '== 1. Unread count (GET /conferences/:id/inbox/count)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) AS count FROM public.conference_updates u
WHERE u."conferenceId" = :'conf'::uuid AND NOT EXISTS (
  SELECT 1 FROM public.inbox_read_states r WHERE r."sourceId" = u.id
  AND r."userId" = :'usr'::uuid AND r."conferenceId" = u."conferenceId" AND r.kind = 'CONFERENCE'
);

\echo
\echo '== 2. Every paper of the conference (review coordination, review progress, analytics)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, title, status FROM public.papers WHERE "conferenceId" = :'conf'::uuid;

\echo
\echo '== 3. Every assignment of the conference'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, "paperId", status FROM public.reviewer_assignments WHERE "conferenceId" = :'conf'::uuid;

\echo
\echo '== 4. Every review of the conference'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, "paperId", "submittedAt" FROM public.reviews WHERE "conferenceId" = :'conf'::uuid;

\echo
\echo '== 5. The caller''s memberships (the permission guard)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id FROM public.memberships WHERE "userId" = :'usr'::uuid;

\echo
\echo '== Permission functions called in this transaction: calls, total ms'
SELECT funcname, calls, round(total_time::numeric, 1) AS total_ms
FROM pg_stat_xact_user_functions ORDER BY total_time DESC;
ROLLBACK;
