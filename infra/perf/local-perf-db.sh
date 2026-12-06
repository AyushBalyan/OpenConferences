#!/usr/bin/env bash
# A production-sized LOCAL database for measuring query time. Invented data only.
#
# It uses the same local Postgres as infra/testing/local-test-db.sh, in its own
# database (perf_local_test), so the integration tests' database is left alone. It
# never reads .env and only ever talks to 127.0.0.1:55432.
#
#   infra/perf/local-perf-db.sh prepare          # create, migrate and fill (idempotent)
#   infra/perf/local-perf-db.sh explain          # time the slow statements as the API's role
#   infra/perf/local-perf-db.sh psql [args...]   # psql as owner
#   infra/perf/local-perf-db.sh drop
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
PORT=55432
DB=perf_local_test
URL="postgresql://openconferences@127.0.0.1:${PORT}/${DB}"
export LANG=C LC_ALL=C

psql_local() { "$PG_BIN/psql" -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PORT" -U openconferences "$@"; }
exists() { [ "$(psql_local -d postgres -Atc "select 1 from pg_database where datname='$DB'")" = 1 ]; }

prepare() {
  "$ROOT/infra/testing/local-test-db.sh" start >/dev/null
  if ! exists; then
    "$PG_BIN/createdb" -h 127.0.0.1 -p "$PORT" -U openconferences "$DB"
    psql_local -d "$DB" -f "$ROOT/infra/postgres/init/01-extensions.sql"
    sed "s/DATABASE openconferences /DATABASE $DB /" "$ROOT/infra/postgres/init/02-app-roles.sql" |
      psql_local -d "$DB"
  fi
  (
    cd "$ROOT/packages/db"
    export DATABASE_URL="$URL"
    node -e "import('../../infra/testing/local-test-target.mjs').then(m => m.assertLocalDatabaseUrl(process.env.DATABASE_URL))"
    npx prisma db execute --file prisma/predeploy.sql --schema prisma/schema.prisma >/dev/null
    npx prisma migrate deploy --schema prisma/schema.prisma | grep -E 'applied|No pending' || true
    npx tsx prisma/perf-fill.ts
  )
  psql_local -d "$DB" -c "ANALYZE" >/dev/null
  echo "Filled $URL"
}

case "${1:-}" in
  prepare) prepare ;;
  explain) exists || prepare; psql_local -d "$DB" -f "$ROOT/infra/perf/explain.sql" ;;
  psql) shift; psql_local -d "$DB" "$@" ;;
  drop) exists && "$PG_BIN/dropdb" -h 127.0.0.1 -p "$PORT" -U openconferences "$DB" || echo "Not there" ;;
  *) sed -n '2,12p' "$0"; exit 1 ;;
esac
