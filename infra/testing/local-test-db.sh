#!/usr/bin/env bash
# Persistent, disposable LOCAL Postgres for API integration tests.
#
# It never reads .env and only ever talks to 127.0.0.1:55432/release_test, so it
# cannot reach the shared/production database configured in the root .env.
#
#   infra/testing/local-test-db.sh start      # start (creates + migrates on first run)
#   infra/testing/local-test-db.sh stop
#   infra/testing/local-test-db.sh status
#   infra/testing/local-test-db.sh migrate    # apply new Prisma migrations
#   infra/testing/local-test-db.sh env        # print exports for manual use
#   infra/testing/local-test-db.sh test [vitest args...]   # start, migrate, run API tests
#
# Tests that sign in also need Redis on 127.0.0.1:6379. "start" and "test" start
# one if a Redis server is installed and none is listening; "stop" stops it
# again if this script started it. Redis is looked for in REDIS_BIN, then in
# ~/.openconferences/redis/bin, then on PATH. It keeps nothing on disk.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
DATA_DIR="${OPENCONFERENCES_TEST_PGDATA:-$HOME/.openconferences/test-postgres}"
PORT=55432
DB=release_test
MARKER=selective-release-test
URL="postgresql://openconferences@127.0.0.1:${PORT}/${DB}"
SERVER="postgresql://openconferences@127.0.0.1:${PORT}"
REDIS_HOME="${OPENCONFERENCES_TEST_REDIS:-$HOME/.openconferences/redis}"
REDIS_PORT=6379
export LANG=C LC_ALL=C

# Prints the path of a Redis program ("redis-server" or "redis-cli"), or nothing.
find_redis() {
  local name="$1" dir
  for dir in "${REDIS_BIN:-}" "$REDIS_HOME/bin"; do
    if [ -n "$dir" ] && [ -x "$dir/$name" ]; then
      echo "$dir/$name"
      return
    fi
  done
  command -v "$name" 2>/dev/null || true
}

redis_answers() {
  local cli
  cli="$(find_redis redis-cli)"
  [ -n "$cli" ] && [ "$("$cli" -h 127.0.0.1 -p "$REDIS_PORT" ping 2>/dev/null)" = "PONG" ]
}

start_redis() {
  if redis_answers; then return; fi
  local server
  server="$(find_redis redis-server)"
  if [ -z "$server" ]; then
    echo "Redis is not installed, so tests that sign in will fail here. CI still runs them." >&2
    return
  fi
  mkdir -p "$REDIS_HOME/run"
  # Loopback only, nothing saved to disk: it is a scratch store for test sessions.
  "$server" --port "$REDIS_PORT" --bind 127.0.0.1 --save '' --appendonly no \
    --daemonize yes --dir "$REDIS_HOME/run" --pidfile "$REDIS_HOME/run/redis.pid" \
    --logfile "$REDIS_HOME/run/redis.log" >/dev/null
  local tries=0
  until redis_answers; do
    tries=$((tries + 1))
    if [ "$tries" -gt 50 ]; then
      echo "Redis did not start. See $REDIS_HOME/run/redis.log" >&2
      return 1
    fi
    sleep 0.1
  done
}

# Stops Redis only when this script started it.
stop_redis() {
  local pidfile="$REDIS_HOME/run/redis.pid" cli
  cli="$(find_redis redis-cli)"
  if [ -f "$pidfile" ] && [ -n "$cli" ]; then
    "$cli" -h 127.0.0.1 -p "$REDIS_PORT" shutdown nosave >/dev/null 2>&1 || true
    rm -f "$pidfile"
  fi
}

psql_local() { "$PG_BIN/psql" -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PORT" -U openconferences "$@"; }

running() { "$PG_BIN/pg_ctl" -D "$DATA_DIR" status >/dev/null 2>&1; }

start() {
  local fresh=0
  if [ ! -f "$DATA_DIR/PG_VERSION" ]; then
    mkdir -p "$(dirname "$DATA_DIR")"
    "$PG_BIN/initdb" -D "$DATA_DIR" -U openconferences --auth=trust --locale=C -E UTF8 >/dev/null
    fresh=1
  fi
  if ! running; then
    # TCP on loopback only; no Unix socket (long paths break it on macOS).
    "$PG_BIN/pg_ctl" -D "$DATA_DIR" -l "$DATA_DIR/server.log" -w \
      -o "-p $PORT -c unix_socket_directories='' -c listen_addresses=127.0.0.1" start >/dev/null
  fi
  if [ "$fresh" = 1 ]; then
    "$PG_BIN/createdb" -h 127.0.0.1 -p "$PORT" -U openconferences "$DB"
    psql_local -d "$DB" -f "$ROOT/infra/postgres/init/01-extensions.sql"
    sed "s/DATABASE openconferences /DATABASE $DB /" "$ROOT/infra/postgres/init/02-app-roles.sql" |
      psql_local -d "$DB"
    psql_local -d "$DB" -c "CREATE SCHEMA local_test; CREATE TABLE local_test.task_marker(id text PRIMARY KEY); INSERT INTO local_test.task_marker VALUES ('$MARKER');"
    migrate
  fi
  echo "Local test DB running at $URL"
}

migrate() {
  (
    cd "$ROOT/packages/db"
    export DATABASE_URL="$URL"
    node -e "import('../../infra/testing/local-test-target.mjs').then(m => m.assertLocalDatabaseUrl(process.env.DATABASE_URL))"
    npx prisma db execute --file prisma/predeploy.sql --schema prisma/schema.prisma >/dev/null
    npx prisma migrate deploy --schema prisma/schema.prisma | grep -E 'Datasource|applied|No pending'
  )
}

print_env() {
  cat <<EOF
export DATABASE_URL='$URL'
export REVIEW_RELEASE_TEST_DATABASE_URL='$URL'
export REGISTRATIONS_TEST_DATABASE_URL='$URL'
export REDIS_URL='redis://127.0.0.1:6379/15'
export LOCAL_TEST_DATABASE_MARKER='$MARKER'
EOF
  "$ROOT/infra/testing/extra-test-dbs.sh" --env "$SERVER"
}

case "${1:-}" in
  start)
    start
    start_redis
    ;;
  stop)
    stop_redis
    running && "$PG_BIN/pg_ctl" -D "$DATA_DIR" -m fast stop || echo "Not running"
    ;;
  status) running && echo "Running at $URL" || echo "Stopped" ;;
  migrate) running || start; migrate ;;
  env) print_env ;;
  test)
    shift
    running || start
    start_redis
    migrate
    eval "$(print_env)"
    # Some test files insist on their own database; without these they are skipped.
    PG_BIN="$PG_BIN" "$ROOT/infra/testing/extra-test-dbs.sh" "$SERVER" >/dev/null
    unset DIRECT_URL
    cd "$ROOT/apps/api"
    npx vitest run --config vitest.integration.config.ts "$@"
    ;;
  *)
    sed -n '2,17p' "$0"
    exit 1
    ;;
esac
