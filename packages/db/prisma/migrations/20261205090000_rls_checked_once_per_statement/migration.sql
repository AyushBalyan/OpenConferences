-- Row-security rules for the API's role, rewritten so that who the caller is
-- and what they belong to is worked out once per statement, not once per row.
--
-- Nothing about who may see or change what is different. Before, a rule such
-- as "this row's conference is the one in context, and the caller is in it"
-- called its helper functions with the row's own columns, so Postgres ran them
-- for every row: about 10,700 calls and 1.8 seconds to count the unread
-- updates of one conference. Now, when a conference (or organisation) is in
-- context, the row is compared with that id and the membership check runs on
-- that one id inside a scalar subquery, which Postgres evaluates once. When
-- nothing is in context, the rule falls back to the same per-row function as
-- before, so requests that span conferences behave exactly as they did.
--
-- The statements below were generated from the rules as they stood, by textual
-- substitution, and every old/new pair was compared row by row across people
-- and contexts (see docs/performance-baseline.md). They change expressions
-- only: no rule is added or dropped, and the worker's rules are untouched.

-- The id in context as a uuid, or NULL when it is not one, so a malformed
-- context means "no match" and never an error.
CREATE FUNCTION public.app_uuid_or_null(value text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE
    WHEN value ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    THEN value::uuid
  END;
$$;
REVOKE ALL ON FUNCTION public.app_uuid_or_null(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_uuid_or_null(text) TO openconferences_api, openconferences_worker;

ALTER POLICY audit_logs_api_select ON public."audit_logs"
  USING (((SELECT public.app_is_platform_admin()) OR (("organizationId" IS NOT NULL) AND public.app_user_in_org("organizationId")) OR (("conferenceId" IS NOT NULL) AND public.app_user_in_conference("conferenceId"))));

ALTER POLICY authorships_api_delete ON public."authorships"
  USING ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = authorships."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END))));

ALTER POLICY authorships_api_insert ON public."authorships"
  WITH CHECK ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = authorships."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY authorships_api_select ON public."authorships"
  USING ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = authorships."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY authorships_api_update ON public."authorships"
  USING ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = authorships."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = authorships."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY bids_api_all ON public."bids"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY conference_update_reader ON public."conference_updates"
  USING (((("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_can_read_conference_updates(public.app_uuid_or_null(public.app_current_conference_id()), public.app_uuid_or_null(public.app_current_org_id())))));

ALTER POLICY conferences_api_delete ON public."conferences"
  USING ((SELECT public.app_is_platform_admin()));

ALTER POLICY conferences_api_insert ON public."conferences"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY conferences_api_select ON public."conferences"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY conferences_api_update ON public."conferences"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY conflicts_of_interest_api_all ON public."conflicts_of_interest"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY decisions_api_all ON public."decisions"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY file_assets_api_delete ON public."file_assets"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY file_assets_api_insert ON public."file_assets"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY file_assets_api_select ON public."file_assets"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY file_assets_api_update ON public."file_assets"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY inbox_recipient ON public."inbox_read_states"
  USING (((("userId")::text = (SELECT public.app_current_user_id())) AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id())) AND ((kind <> 'CONFERENCE'::text) OR ((("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_can_read_conference_updates(public.app_uuid_or_null(public.app_current_conference_id()), public.app_uuid_or_null(public.app_current_org_id())))))))
  WITH CHECK (((("userId")::text = (SELECT public.app_current_user_id())) AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id())) AND ((kind <> 'CONFERENCE'::text) OR ((("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_can_read_conference_updates(public.app_uuid_or_null(public.app_current_conference_id()), public.app_uuid_or_null(public.app_current_org_id())))))));

ALTER POLICY invoice_daily_counters_runtime ON public."invoice_daily_counters"
  USING ((((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id())) AND ((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id()))))
  WITH CHECK ((((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id())) AND ((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id()))));

ALTER POLICY invoices_api_all ON public."invoices"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY memberships_api_delete ON public."memberships"
  USING ((public.app_user_in_org("organizationId") OR (SELECT public.app_is_platform_admin())));

ALTER POLICY memberships_api_insert ON public."memberships"
  WITH CHECK (((SELECT public.app_is_platform_admin()) OR public.app_user_in_org("organizationId") OR (("userId")::text = (SELECT public.app_current_user_id()))));

ALTER POLICY memberships_api_select ON public."memberships"
  USING (((SELECT public.app_is_platform_admin()) OR (("userId")::text = (SELECT public.app_current_user_id())) OR public.app_user_in_org("organizationId")));

ALTER POLICY memberships_api_update ON public."memberships"
  USING ((public.app_user_in_org("organizationId") OR (SELECT public.app_is_platform_admin())))
  WITH CHECK ((public.app_user_in_org("organizationId") OR (SELECT public.app_is_platform_admin())));

ALTER POLICY organizations_api_delete ON public."organizations"
  USING ((SELECT public.app_is_platform_admin()));

ALTER POLICY organizations_api_insert ON public."organizations"
  WITH CHECK ((((SELECT public.app_current_user_id()) IS NOT NULL) AND ((SELECT public.app_current_org_id()) IS NULL OR (id)::text = (SELECT public.app_current_org_id()))));

ALTER POLICY organizations_api_select ON public."organizations"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN ((id)::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org(id) END));

ALTER POLICY organizations_api_update ON public."organizations"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN ((id)::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org(id) END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN ((id)::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org(id) END));

ALTER POLICY outreach_campaigns_api_insert ON public."outreach_campaigns"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_campaigns_api_select ON public."outreach_campaigns"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_campaigns_api_update ON public."outreach_campaigns"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_campaigns_api_webhook_select ON public."outreach_campaigns"
  USING (((SELECT public.app_current_user_id()) IS NULL));

ALTER POLICY outreach_campaigns_api_webhook_update ON public."outreach_campaigns"
  USING (((SELECT public.app_current_user_id()) IS NULL))
  WITH CHECK (((SELECT public.app_current_user_id()) IS NULL));

ALTER POLICY outreach_recipients_api_delete ON public."outreach_recipients"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY outreach_recipients_api_insert ON public."outreach_recipients"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_recipients_api_select ON public."outreach_recipients"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_recipients_api_update ON public."outreach_recipients"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY outreach_recipients_api_webhook_select ON public."outreach_recipients"
  USING (((SELECT public.app_current_user_id()) IS NULL));

ALTER POLICY outreach_recipients_api_webhook_update ON public."outreach_recipients"
  USING (((SELECT public.app_current_user_id()) IS NULL))
  WITH CHECK (((SELECT public.app_current_user_id()) IS NULL));

ALTER POLICY paper_versions_api_insert ON public."paper_versions"
  WITH CHECK ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = paper_versions."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY paper_versions_api_select ON public."paper_versions"
  USING ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = paper_versions."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY paper_versions_api_update ON public."paper_versions"
  USING ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = paper_versions."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM papers p WHERE ((p.id = paper_versions."paperId") AND CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN ((p."conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference(p."conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR (p."organizationId")::text = (SELECT public.app_current_org_id()))))));

ALTER POLICY papers_api_delete ON public."papers"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY papers_api_insert ON public."papers"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY papers_api_select ON public."papers"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY papers_api_update ON public."papers"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY rebuttals_api_all ON public."rebuttals"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY review_rounds_api_all ON public."review_rounds"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY reviewer_assignments_api_all ON public."reviewer_assignments"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY invitation_batches_api ON public."reviewer_invitation_batches"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY invitation_changes_api ON public."reviewer_invitation_changes"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK (((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id())));

ALTER POLICY reviewer_digest_api ON public."reviewer_reminder_digests"
  USING ((((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (EXISTS ( SELECT 1 FROM ((conferences c JOIN memberships m ON ((m."organizationId" = c."organizationId"))) JOIN role_grants g ON ((g."membershipId" = m.id))) WHERE ((c.id = reviewer_reminder_digests."conferenceId") AND (c."organizationId" = reviewer_reminder_digests."organizationId") AND ((m."userId")::text = (SELECT public.app_current_user_id())) AND (((m.scope = 'CONFERENCE'::"MembershipScope") AND (m."conferenceId" = c.id) AND (g.role = ANY (ARRAY['ORGANIZER'::"RoleKind", 'CHAIR'::"RoleKind"]))) OR ((m.scope = 'ORGANIZATION'::"MembershipScope") AND (g.role = 'ORG_ADMIN'::"RoleKind"))))))))
  WITH CHECK ((((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (EXISTS ( SELECT 1 FROM ((conferences c JOIN memberships m ON ((m."organizationId" = c."organizationId"))) JOIN role_grants g ON ((g."membershipId" = m.id))) WHERE ((c.id = reviewer_reminder_digests."conferenceId") AND (c."organizationId" = reviewer_reminder_digests."organizationId") AND ((m."userId")::text = (SELECT public.app_current_user_id())) AND (((m.scope = 'CONFERENCE'::"MembershipScope") AND (m."conferenceId" = c.id) AND (g.role = ANY (ARRAY['ORGANIZER'::"RoleKind", 'CHAIR'::"RoleKind"]))) OR ((m.scope = 'ORGANIZATION'::"MembershipScope") AND (g.role = 'ORG_ADMIN'::"RoleKind"))))))));

ALTER POLICY reviewer_digest_platform ON public."reviewer_reminder_digests"
  USING (((SELECT public.app_is_platform_admin()) AND ((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (EXISTS ( SELECT 1 FROM conferences c WHERE ((c.id = reviewer_reminder_digests."conferenceId") AND (c."organizationId" = reviewer_reminder_digests."organizationId"))))))
  WITH CHECK (((SELECT public.app_is_platform_admin()) AND ((SELECT public.app_current_conference_id()) IS NULL OR ("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (EXISTS ( SELECT 1 FROM conferences c WHERE ((c.id = reviewer_reminder_digests."conferenceId") AND (c."organizationId" = reviewer_reminder_digests."organizationId"))))));

ALTER POLICY reviews_api_all ON public."reviews"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY role_grants_api_delete ON public."role_grants"
  USING (((SELECT public.app_is_platform_admin()) OR (EXISTS ( SELECT 1 FROM memberships m WHERE ((m.id = role_grants."membershipId") AND public.app_user_in_org(m."organizationId"))))));

ALTER POLICY role_grants_api_insert ON public."role_grants"
  WITH CHECK (((SELECT public.app_is_platform_admin()) OR (EXISTS ( SELECT 1 FROM memberships m WHERE ((m.id = role_grants."membershipId") AND public.app_user_in_org(m."organizationId"))))));

ALTER POLICY role_grants_api_select ON public."role_grants"
  USING (((SELECT public.app_is_platform_admin()) OR (EXISTS ( SELECT 1 FROM memberships m WHERE ((m.id = role_grants."membershipId") AND (((m."userId")::text = (SELECT public.app_current_user_id())) OR public.app_user_in_org(m."organizationId")))))));

ALTER POLICY student_verifications_api_all ON public."student_verifications"
  USING ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_org_id()) IS NOT NULL THEN (("organizationId")::text = (SELECT public.app_current_org_id())) AND (SELECT public.app_user_in_org(public.app_uuid_or_null(public.app_current_org_id()))) ELSE public.app_user_in_org("organizationId") END));

ALTER POLICY tracks_api_delete ON public."tracks"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END));

ALTER POLICY tracks_api_insert ON public."tracks"
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY tracks_api_select ON public."tracks"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));

ALTER POLICY tracks_api_update ON public."tracks"
  USING ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))))
  WITH CHECK ((CASE WHEN (SELECT public.app_current_conference_id()) IS NOT NULL THEN (("conferenceId")::text = (SELECT public.app_current_conference_id())) AND (SELECT public.app_user_in_conference(public.app_uuid_or_null(public.app_current_conference_id()))) ELSE public.app_user_in_conference("conferenceId") END AND ((SELECT public.app_current_org_id()) IS NULL OR ("organizationId")::text = (SELECT public.app_current_org_id()))));
