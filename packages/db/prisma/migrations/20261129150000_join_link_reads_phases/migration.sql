-- The author join link works out whether submission is open in SQL, because
-- the person using it is not a member yet. It read the old date columns; it
-- now reads the submission phase row, like the rest of the code (step 3b).
-- The rule itself is unchanged and is the same as effectiveConferenceStatus
-- in packages/schemas/src/conference-phase.ts; a test compares the two.

CREATE OR REPLACE FUNCTION public.app_resolve_conference_by_author_join_token(p_token uuid)
RETURNS TABLE (
  id uuid,
  "organizationId" uuid,
  name text,
  status public."ConferenceStatus"
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id, c."organizationId", c.name,
    CASE
      WHEN c.status <> 'CFP_OPEN' THEN c.status
      WHEN p."closesAt" IS NOT NULL AND clock_timestamp() >= p."closesAt" THEN 'CFP_CLOSED'::public."ConferenceStatus"
      WHEN p."opensAt" IS NULL OR p."closesAt" IS NULL
        OR p."opensAt" >= p."closesAt" OR clock_timestamp() < p."opensAt" THEN 'DRAFT'::public."ConferenceStatus"
      ELSE 'CFP_OPEN'::public."ConferenceStatus"
    END
  FROM public.conferences c
  LEFT JOIN public.conference_phases p
    ON p."conferenceId" = c.id AND p."kind" = 'SUBMISSION'
  WHERE c."authorJoinToken" = p_token
    AND c."deletedAt" IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_resolve_conference_by_author_join_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_resolve_conference_by_author_join_token(uuid) TO openconferences_api;
