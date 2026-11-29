-- Phases as rows (Phase 2, step 3a).
--
-- A conference's dates were nine columns plus two more inside the fee
-- schedule, and the registration deadline was held twice. "conference_phases"
-- holds them as one row per phase: when it opens and when it closes.
--
-- Until cutover the old columns stay the place that is written to, because
-- code and tests merged from `main` still write them. A trigger rebuilds a
-- conference's phase rows whenever the conference changes, so the rows are
-- always right and nothing can write the two out of step. New code reads the
-- rows. At cutover the trigger and the old columns go, and the rows become the
-- only copy (docs/redesign/CUTOVER.md).
--
-- A phase that belongs to a module has a row only while that module is on, so
-- a conference that does not use bidding has no bidding dates at all.
--
-- The registration deadline takes the fee schedule value first and the column
-- second. That is the order billing has always used.

CREATE TABLE public.conference_phases (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "organizationId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "conferenceId" UUID NOT NULL REFERENCES public.conferences(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL CHECK ("kind" IN (
    'SUBMISSION', 'BIDDING', 'REVIEW', 'AUTHOR_RESPONSE', 'DECISION',
    'FINAL_VERSION', 'EARLY_PRICE', 'REGISTRATION'
  )),
  "opensAt" TIMESTAMP(3),
  "closesAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conference_phases_has_a_date" CHECK ("opensAt" IS NOT NULL OR "closesAt" IS NOT NULL)
);

CREATE UNIQUE INDEX "conference_phases_conferenceId_kind_key"
  ON public.conference_phases ("conferenceId", "kind");
CREATE INDEX "conference_phases_kind_closesAt_idx"
  ON public.conference_phases ("kind", "closesAt");

ALTER TABLE public.conference_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conference_phases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.conference_phases FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conference_phases
  TO openconferences_api, openconferences_worker;

-- The rules are the ones on "conferences" itself: whoever may see a conference
-- may see its dates, and whoever may change it may change them. The rows are
-- written by the trigger below as part of a change to the conference row, in
-- the same tenant context, which is why the rules have to match.
CREATE POLICY conference_phases_api_select ON public.conference_phases
  FOR SELECT TO openconferences_api
  USING (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY conference_phases_api_insert ON public.conference_phases
  FOR INSERT TO openconferences_api
  WITH CHECK (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY conference_phases_api_update ON public.conference_phases
  FOR UPDATE TO openconferences_api
  USING (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  )
  WITH CHECK (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY conference_phases_api_delete ON public.conference_phases
  FOR DELETE TO openconferences_api
  USING (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY conference_phases_worker_all ON public.conference_phases
  FOR ALL TO openconferences_worker USING (true) WITH CHECK (true);

-- A date kept as text inside the fee schedule, or NULL when it is missing or
-- not a date. Stored in UTC, like the timestamp columns.
CREATE FUNCTION public.app_fee_schedule_date(schedule JSONB, key TEXT)
RETURNS TIMESTAMP(3)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF schedule IS NULL OR jsonb_typeof(schedule -> key) IS DISTINCT FROM 'string' THEN
    RETURN NULL;
  END IF;
  RETURN ((schedule ->> key)::timestamptz AT TIME ZONE 'UTC')::timestamp(3);
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- Rebuilds the phase rows of one conference from its date columns, its fee
-- schedule and the modules that are on.
CREATE FUNCTION public.app_sync_conference_phases()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  wanted RECORD;
BEGIN
  FOR wanted IN
    SELECT *
    FROM (VALUES
      ('SUBMISSION',      NEW."cfpOpensAt",     NEW."cfpClosesAt",       NULL),
      ('BIDDING',         NEW."biddingOpensAt", NEW."biddingClosesAt",   'reviewerBidding'),
      ('REVIEW',          NULL,                 NEW."reviewDueAt",       NULL),
      ('AUTHOR_RESPONSE', NULL,                 NEW."rebuttalDueAt",     'authorResponse'),
      ('DECISION',        NULL,                 NEW."decisionDueAt",     NULL),
      ('FINAL_VERSION',   NULL,                 NEW."cameraReadyDueAt",  'finalVersions'),
      ('EARLY_PRICE',     NULL,
        public.app_fee_schedule_date(NEW."feeSchedule", 'earlyBirdEndsAt'), 'registration'),
      ('REGISTRATION',    NULL,
        COALESCE(
          public.app_fee_schedule_date(NEW."feeSchedule", 'registrationDeadlineAt'),
          NEW."registrationDueAt"
        ), 'registration')
    ) AS phase(kind, opens_at, closes_at, module)
  LOOP
    IF (wanted.opens_at IS NULL AND wanted.closes_at IS NULL)
       OR (wanted.module IS NOT NULL AND NOT (wanted.module = ANY (NEW."modules"))) THEN
      DELETE FROM public.conference_phases
      WHERE "conferenceId" = NEW.id AND "kind" = wanted.kind;
    ELSE
      INSERT INTO public.conference_phases
        ("organizationId", "conferenceId", "kind", "opensAt", "closesAt")
      VALUES (NEW."organizationId", NEW.id, wanted.kind, wanted.opens_at, wanted.closes_at)
      ON CONFLICT ("conferenceId", "kind") DO UPDATE
        SET "opensAt" = EXCLUDED."opensAt",
            "closesAt" = EXCLUDED."closesAt",
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE public.conference_phases."opensAt" IS DISTINCT FROM EXCLUDED."opensAt"
           OR public.conference_phases."closesAt" IS DISTINCT FROM EXCLUDED."closesAt";
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.app_sync_conference_phases() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_fee_schedule_date(JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_sync_conference_phases()
  TO openconferences_api, openconferences_worker;
GRANT EXECUTE ON FUNCTION public.app_fee_schedule_date(JSONB, TEXT)
  TO openconferences_api, openconferences_worker;

CREATE TRIGGER conferences_sync_phases
AFTER INSERT OR UPDATE OF
  "cfpOpensAt", "cfpClosesAt", "biddingOpensAt", "biddingClosesAt", "reviewDueAt",
  "rebuttalDueAt", "decisionDueAt", "cameraReadyDueAt", "registrationDueAt",
  "feeSchedule", "modules"
ON public.conferences
FOR EACH ROW EXECUTE FUNCTION public.app_sync_conference_phases();

-- Existing conferences: build their rows now. Touching one of the watched
-- columns runs the trigger for every row without changing any value.
UPDATE public.conferences SET "modules" = "modules";
