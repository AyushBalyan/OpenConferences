#!/usr/bin/env bash
# The Phase 2 name search: no conference, organiser, country or currency that
# belongs to one customer may be written into code, seeds or default copy.
#
#   infra/redesign/name-search.sh
#
# It searches the new code only. Left out on purpose:
#   - apps/web, the current web app, which Phase 4 replaces;
#   - migrations, which record what existing data was and cannot change;
#   - tests, which may use any invented example;
#   - packages/schemas/src/fee-local-price.ts, the one file allowed to name a
#     country and currency so the current web app keeps working (plan
#     decision 5);
#   - the Privacy and Terms pages of apps/web-v2, carried over as they are:
#     they name the country whose law governs the product and where its
#     database is, which is a fact about the operator, not about a customer.
# Add a name here when a new customer's name turns up in an audit.
set -euo pipefail

cd "$(dirname "$0")/../.."

PATTERN='icamcds|amiip|sentishift|fresi\.org/|@fresi\.org|\bindia\b|\bindian\b|rupee|\bINR\b|Asia/Kolkata'

matches="$(
  grep -rnIiE "$PATTERN" \
    apps/api/src apps/worker/src apps/web-v2/src \
    packages/config/src packages/contracts/src packages/db/src packages/schemas/src \
    packages/db/prisma/seed.ts packages/db/prisma/seed-redesign.ts \
    --include='*.ts' --include='*.tsx' --include='*.mjs' 2>/dev/null |
    grep -vE '\.test\.tsx?:|/fee-local-price\.ts:|/web-v2/src/app/(privacy|terms)/page\.tsx:' || true
)"

if [ -n "$matches" ]; then
  echo "A customer's name is written into the code:"
  echo "$matches"
  exit 1
fi
echo "Name search clean."
