-- Run on the isolated pre-cutover restore with psql -X -v ON_ERROR_STOP=1.
-- Aggregate evidence only. Use the restore owner so RLS cannot hide rows.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '60s';
SET LOCAL row_security = off;
SELECT current_setting('server_version') AS postgres_version,
       count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied,
       count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS unresolved
FROM public._prisma_migrations;

SELECT count(*) AS duplicate_platform_template_groups FROM (
  SELECT key, version FROM public.notification_templates
  WHERE "organizationId" IS NULL GROUP BY key, version HAVING count(*) > 1
) duplicates;

SELECT count(*) AS legacy_org_without_membership
FROM public.users u WHERE u."organizationId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM public.memberships m
  WHERE m."userId" = u.id AND m."organizationId" = u."organizationId"
);

SELECT count(*) AS drafts_missing_affiliations FROM public.papers p
WHERE p.status = 'DRAFT' AND EXISTS (
  SELECT 1 FROM public.authorships a
  WHERE a."paperId" = p.id AND coalesce(a.affiliation, '') ~ '^[[:space:]]*$'
);

SELECT count(*) AS payments_outside_default_mapping
FROM public.payments WHERE provider IS DISTINCT FROM 'razorpay';

SELECT currency, kind, status, count(*) AS rows, sum("amountMinor") AS total_minor
FROM public.payments GROUP BY currency, kind, status ORDER BY currency, kind, status;
ROLLBACK;
