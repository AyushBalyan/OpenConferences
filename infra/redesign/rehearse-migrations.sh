#!/usr/bin/env bash
# Rehearses the redesign's migrations on data shaped like production's.
#
# Production will pass through every redesign migration at cutover, so each one
# has to work on existing rows and leave existing conferences behaving as they
# do today. This script:
#
#   1. builds a scratch database with only the migrations production has,
#   2. loads invented data in the shapes the Phase 1 audit found,
#   3. applies the migrations added since,
#   4. runs the assertions in infra/redesign/rehearsal/assert.sql.
#
#   infra/redesign/rehearse-migrations.sh
#
# By default it uses the local redesign Postgres server on port 55433. Set
# REHEARSAL_SERVER to another local server URL (no database name) to use that.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$ROOT/infra/redesign/rehearsal"
# The last migration `main` had when the redesign branched. Everything after it
# is redesign work, except the migrations listed next.
BASELINE=20261123090000_bot_registration_finance_scopes
# Migrations added on `main` since, and merged in. Production already has them,
# although their names sort after the redesign's own, so at cutover the
# redesign's migrations are applied on top of them. Add each new one here when
# `main` is merged into `redesign`.
ALSO_ON_MAIN=" 20261205090000_rls_checked_once_per_statement 20261205160000_notification_logs_template_index 20261226090000_reconcile_invoice_presence 20261226110000_conference_closure "
DB=migration_rehearsal_$$

if [ -z "${REHEARSAL_SERVER:-}" ]; then
  "$ROOT/infra/redesign/db.sh" start >/dev/null
  SERVER="postgresql://openconferences@127.0.0.1:55433"
else
  SERVER="$REHEARSAL_SERVER"
fi
case "$SERVER" in
  postgresql://*@127.0.0.1:* | postgresql://*@localhost:*) ;;
  *)
    echo "Refusing: the rehearsal only runs against a server on this machine." >&2
    exit 1
    ;;
esac
URL="$SERVER/$DB"

find_psql() {
  if [ -n "${PG_BIN:-}" ]; then
    echo "$PG_BIN/psql"
  elif command -v psql >/dev/null 2>&1; then
    command -v psql
  else
    local dir
    for dir in /opt/homebrew/opt/postgresql@17/bin /opt/homebrew/opt/postgresql@16/bin \
      /usr/local/opt/postgresql@17/bin /usr/lib/postgresql/17/bin /usr/lib/postgresql/16/bin; do
      if [ -x "$dir/psql" ]; then
        echo "$dir/psql"
        return
      fi
    done
    echo "psql not found. Set PG_BIN to the Postgres bin directory." >&2
    exit 1
  fi
}
PSQL="$(find_psql)"
sql() { "$PSQL" -q -v ON_ERROR_STOP=1 "$@"; }

WORK="$ROOT/packages/db/.rehearsal"
cleanup() {
  rm -rf "$WORK"
  sql "$SERVER/postgres" -c "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

sql "$SERVER/postgres" -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
sql "$URL" \
  -c 'CREATE EXTENSION IF NOT EXISTS "pgcrypto"' \
  -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"' \
  -c 'CREATE EXTENSION IF NOT EXISTS "citext"'

# A copy of the migrations folder that stops at the baseline.
rm -rf "$WORK"
mkdir -p "$WORK/migrations"
cp "$ROOT/packages/db/prisma/schema.prisma" "$WORK/schema.prisma"
cp "$ROOT/packages/db/prisma/migrations/migration_lock.toml" "$WORK/migrations/"
after=0
for dir in "$ROOT"/packages/db/prisma/migrations/*/; do
  name="$(basename "$dir")"
  if [[ "$name" < "$BASELINE" || "$name" == "$BASELINE" || "$ALSO_ON_MAIN" == *" $name "* ]]; then
    cp -R "$dir" "$WORK/migrations/$name"
  else
    after=$((after + 1))
  fi
done
cat >"$WORK/prisma.config.ts" <<'CONFIG'
import { defineConfig } from 'prisma/config';

export default defineConfig({ schema: 'schema.prisma', migrations: { path: 'migrations' } });
CONFIG

quiet() { grep -vE 'WARN|warn |pris\.ly|Loaded Prisma config|skipping environment|trace-warnings|MODULE_TYPELESS|Reparsing|eliminate this warning|^$' || true; }

(
  cd "$ROOT/packages/db"
  export DATABASE_URL="$URL"
  unset DIRECT_URL
  npx prisma db execute --file prisma/predeploy.sql --schema prisma/schema.prisma >/dev/null 2>&1
  npx prisma migrate deploy --config .rehearsal/prisma.config.ts 2>&1 | quiet | tail -1
)

sql "$URL" -f "$HERE/fixture.sql"
sql "$URL" -f "$HERE/snapshot.sql"

(
  cd "$ROOT/packages/db"
  export DATABASE_URL="$URL"
  unset DIRECT_URL
  npx prisma migrate deploy 2>&1 | quiet | tail -1
)

sql "$URL" -f "$HERE/assert.sql"
echo "Rehearsal passed: $after migration(s) applied on top of the baseline."
