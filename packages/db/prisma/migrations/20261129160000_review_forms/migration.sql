-- Review forms (Phase 2, step 4a).
--
-- What a reviewer is asked was fixed in code: three scores from 1 to 5, a
-- recommendation, a confidence and two comment boxes. "review_forms" holds it
-- per conference instead, as numbered versions. A version is never changed
-- once it exists; a change to the form is a new version. Every review records
-- the version it was written against, so an old review can always be read
-- with the questions it answered.
--
-- Every conference gets version 1, which is the form in use today. A trigger
-- gives the same to any conference created later, so that code and tests
-- merged from `main` need no change.

CREATE TABLE public.review_forms (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "organizationId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "conferenceId" UUID NOT NULL REFERENCES public.conferences(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "version" INTEGER NOT NULL CHECK ("version" >= 1),
  "definition" JSONB NOT NULL,
  "createdById" UUID REFERENCES public.users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "review_forms_conferenceId_version_key"
  ON public.review_forms ("conferenceId", "version");

ALTER TABLE public.review_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_forms FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_forms FROM PUBLIC;
-- No UPDATE and no DELETE for the API: a version is never changed. The roles
-- are given every right on new tables by default, so these are taken away.
REVOKE ALL ON public.review_forms FROM openconferences_api;
GRANT SELECT, INSERT ON public.review_forms TO openconferences_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_forms TO openconferences_worker;

-- Whoever may see a conference may see its form; whoever may change the
-- conference may add a version. The same rules as "conferences" itself,
-- because version 1 is written as part of creating the conference.
CREATE POLICY review_forms_api_select ON public.review_forms
  FOR SELECT TO openconferences_api
  USING (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY review_forms_api_insert ON public.review_forms
  FOR INSERT TO openconferences_api
  WITH CHECK (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY review_forms_worker_all ON public.review_forms
  FOR ALL TO openconferences_worker USING (true) WITH CHECK (true);

-- The form in use before forms could be changed. Kept in step with
-- STANDARD_REVIEW_FORM in packages/schemas/src/review-form.ts; a test
-- compares the two.
CREATE FUNCTION public.app_standard_review_form()
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT '{
    "criteria": [
      {"key": "originality", "label": "Originality", "min": 1, "max": 5, "required": true},
      {"key": "clarity", "label": "Clarity", "min": 1, "max": 5, "required": true},
      {"key": "significance", "label": "Significance", "min": 1, "max": 5, "required": true}
    ],
    "recommendation": {"required": true},
    "confidence": {"required": false, "min": 1, "max": 5},
    "commentsToAuthors": {"required": true},
    "commentsToChairs": {"required": false}
  }'::jsonb;
$$;

CREATE FUNCTION public.app_create_first_review_form()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.review_forms ("organizationId", "conferenceId", "version", "definition")
  VALUES (NEW."organizationId", NEW.id, 1, public.app_standard_review_form())
  ON CONFLICT ("conferenceId", "version") DO NOTHING;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.app_standard_review_form() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_create_first_review_form() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_standard_review_form()
  TO openconferences_api, openconferences_worker;
GRANT EXECUTE ON FUNCTION public.app_create_first_review_form()
  TO openconferences_api, openconferences_worker;

CREATE TRIGGER conferences_first_review_form
AFTER INSERT ON public.conferences
FOR EACH ROW EXECUTE FUNCTION public.app_create_first_review_form();

-- Existing conferences.
INSERT INTO public.review_forms ("organizationId", "conferenceId", "version", "definition")
SELECT c."organizationId", c.id, 1, public.app_standard_review_form()
FROM public.conferences c
ON CONFLICT ("conferenceId", "version") DO NOTHING;

-- Every review records its form version. Existing reviews were all written
-- against the form that is now version 1; they are stamped and never
-- re-checked. The default keeps older code that does not set it working.
ALTER TABLE public.reviews ADD COLUMN "formVersion" INTEGER NOT NULL DEFAULT 1;
