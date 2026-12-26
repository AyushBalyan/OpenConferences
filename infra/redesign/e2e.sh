#!/usr/bin/env bash
# Browser tests for apps/web-v2 against the real API, worker, database, Redis
# and file store. Nothing is mocked.
#
#   infra/redesign/e2e.sh            # run every test
#   infra/redesign/e2e.sh --headed   # extra arguments go to Playwright
#
# On a developer's machine this uses the local redesign database (started if
# needed) and expects Redis on 6379 and MinIO on 9000; see
# docs/redesign/LOCAL_DEVELOPMENT.md. If `pnpm redesign:dev` is already
# running, its servers are used and left running. In CI the workflow provides
# the database and the services, and sets E2E_PSQL.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:3101/api/v1}"
export WEB_URL="${WEB_URL:-http://localhost:3100}"
# The tests sign in many times a minute from one address; the API ignores this in production.
export AUTH_RELAX_RATE_LIMITS=true

echo "==> Checking that the database is local"
pnpm --silent --filter @openconferences/db check:local

if [ -z "${CI:-}" ]; then
  echo "==> Starting the local redesign database"
  infra/redesign/db.sh start
  echo "==> Applying migrations"
  pnpm --filter @openconferences/db migrate:deploy >/dev/null
fi

echo "==> Making sure the file store has the redesign's bucket"
pnpm --silent --filter @openconferences/api exec node scripts/ensure-local-bucket.mjs

echo "==> Seeding the invented conference, with submissions open"
pnpm turbo run build --filter=@openconferences/db --output-logs=errors-only >/dev/null
SEED_OUTPUT="$(pnpm --silent --filter @openconferences/db seed:redesign)"
E2E_SUBMIT_LINK="$(printf '%s\n' "$SEED_OUTPUT" | sed -n 's/^Submit link: //p' | tail -1)"
if [ -z "$E2E_SUBMIT_LINK" ]; then
  echo "The seed did not print a submit link:" >&2
  printf '%s\n' "$SEED_OUTPUT" >&2
  exit 1
fi
export E2E_SUBMIT_LINK

echo "==> Seeding the demo conference"
if [ -z "${DEMO_PASSWORD:-}" ]; then
  DEMO_PASSWORD="$(sed -n 's/^DEMO_PASSWORD=//p' .env.redesign | tail -1)"
fi
export DEMO_PASSWORD
# The invitation tests open the stored invitation email, which is sealed with this.
if [ -z "${BETTER_AUTH_SECRET:-}" ]; then
  BETTER_AUTH_SECRET="$(sed -n 's/^BETTER_AUTH_SECRET=//p' .env.redesign | tail -1)"
fi
export BETTER_AUTH_SECRET
pnpm --silent --filter @openconferences/db seed:demo >/dev/null

up() { curl -sf -m 3 -o /dev/null "$1"; }

SERVERS_PID=""
stop_servers() {
  if [ -n "$SERVERS_PID" ]; then
    echo "==> Stopping the servers this script started"
    pkill -TERM -P "$SERVERS_PID" 2>/dev/null || true
    kill -TERM "$SERVERS_PID" 2>/dev/null || true
    wait "$SERVERS_PID" 2>/dev/null || true
  fi
}
trap stop_servers EXIT

if up "$API_URL/healthz" && up "$WEB_URL/health"; then
  echo "==> Using the servers that are already running"
else
  echo "==> Starting the API, the worker and apps/web-v2"
  LOG="${TMPDIR:-/tmp}/openconferences-redesign-e2e.log"
  pnpm turbo run dev \
    --filter=@openconferences/api \
    --filter=@openconferences/worker \
    --filter=@openconferences/web-v2 >"$LOG" 2>&1 &
  SERVERS_PID=$!
  for _ in $(seq 1 90); do
    if up "$API_URL/healthz" && up "$WEB_URL/health"; then break; fi
    if ! kill -0 "$SERVERS_PID" 2>/dev/null; then
      echo "The servers stopped while starting. Last lines of $LOG:" >&2
      tail -40 "$LOG" >&2
      exit 1
    fi
    sleep 2
  done
  if ! (up "$API_URL/healthz" && up "$WEB_URL/health"); then
    echo "The servers did not come up in time. Last lines of $LOG:" >&2
    tail -40 "$LOG" >&2
    exit 1
  fi
fi

echo "==> Running the browser tests"
pnpm exec playwright test --config playwright.redesign.config.ts "$@"
