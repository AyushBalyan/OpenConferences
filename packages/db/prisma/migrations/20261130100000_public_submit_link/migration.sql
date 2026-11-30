-- The page an author lands on from a conference's submit link has to name the
-- conference before the person has an account (decision D16). This function
-- returns only what that page shows, for one submit link, and changes nothing.
-- It runs as its owner because the visitor is not a member of anything yet.
--
-- The status rule is the same as in app_resolve_conference_by_author_join_token
-- and effectiveConferenceStatus in packages/schemas/src/conference-phase.ts.

CREATE OR REPLACE FUNCTION public.app_public_submit_link(p_token uuid)
RETURNS TABLE (
  "conferenceName" text,
  "organizationName" text,
  "websiteUrl" text,
  "timeZone" text,
  status public."ConferenceStatus",
  "opensAt" timestamp(3),
  "closesAt" timestamp(3)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.name, o.name, c."websiteUrl", COALESCE(c."timeZone", o."timeZone"),
    CASE
      WHEN c.status <> 'CFP_OPEN' THEN c.status
      WHEN p."closesAt" IS NOT NULL AND clock_timestamp() >= p."closesAt" THEN 'CFP_CLOSED'::public."ConferenceStatus"
      WHEN p."opensAt" IS NULL OR p."closesAt" IS NULL
        OR p."opensAt" >= p."closesAt" OR clock_timestamp() < p."opensAt" THEN 'DRAFT'::public."ConferenceStatus"
      ELSE 'CFP_OPEN'::public."ConferenceStatus"
    END,
    p."opensAt", p."closesAt"
  FROM public.conferences c
  JOIN public.organizations o ON o.id = c."organizationId"
  LEFT JOIN public.conference_phases p
    ON p."conferenceId" = c.id AND p."kind" = 'SUBMISSION'
  WHERE c."authorJoinToken" = p_token
    AND c."deletedAt" IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_public_submit_link(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_public_submit_link(uuid) TO openconferences_api;
