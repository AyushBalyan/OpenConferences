#!/usr/bin/env bash
# Creates and migrates the separately named databases that some API test files
# insist on. Each of those files refuses to run against any other database, so
# without these the tests are skipped without a word.
#
#   infra/testing/extra-test-dbs.sh <server url>     # prepare all four
#   infra/testing/extra-test-dbs.sh --env <server url>   # print the exports
#
# <server url> is a Postgres URL with no database name, on this machine only,
# for example postgresql://openconferences@127.0.0.1:55432
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NAMES=(analytics_test in_app_updates_test inbox_test reviewer_overview_test)

print_env() {
  local server="$1"
  cat <<EOT
export ANALYTICS_TEST_DATABASE_URL='$server/analytics_test'
export IN_APP_UPDATES_TEST_DATABASE_URL='$server/in_app_updates_test'
export REVIEW_LOCK_TEST_DATABASE_URL='$server/inbox_test'
export REVIEWER_OVERVIEW_TEST_DATABASE_URL='$server/reviewer_overview_test'
EOT
}

if [ "${1:-}" = "--env" ]; then
  print_env "${2:?server url}"
  exit 0
fi

SERVER="${1:?Usage: infra/testing/extra-test-dbs.sh <server url>}"
# The API test run checks this marker in every database it is pointed at, so a
# test can never run against a database that was not made for it.
MARKER="${LOCAL_TEST_DATABASE_MARKER:?Set LOCAL_TEST_DATABASE_MARKER (see infra/testing/local-test-db.sh env)}"
case "$SERVER" in
  postgresql://*@127.0.0.1:* | postgresql://*@localhost:*) ;;
  *)
    echo "Refusing: the server must be on 127.0.0.1 or localhost." >&2
    exit 1
    ;;
esac

PSQL="${PG_BIN:+$PG_BIN/}psql"

for name in "${NAMES[@]}"; do
  if [ "$("$PSQL" "$SERVER/postgres" -Atc "SELECT 1 FROM pg_database WHERE datname = '$name'")" != "1" ]; then
    "$PSQL" "$SERVER/postgres" -q -c "CREATE DATABASE $name"
  fi
  "$PSQL" "$SERVER/$name" -q -v ON_ERROR_STOP=1 \
    -c 'CREATE EXTENSION IF NOT EXISTS "pgcrypto"' \
    -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"' \
    -c 'CREATE EXTENSION IF NOT EXISTS "citext"' \
    -c 'CREATE SCHEMA IF NOT EXISTS local_test' \
    -c 'CREATE TABLE IF NOT EXISTS local_test.task_marker(id text PRIMARY KEY)' \
    -c "INSERT INTO local_test.task_marker VALUES ('$MARKER') ON CONFLICT DO NOTHING"
  (cd "$ROOT" && DATABASE_URL="$SERVER/$name" pnpm --silent db:migrate:deploy >/dev/null)
  echo "Ready: $name"
done
