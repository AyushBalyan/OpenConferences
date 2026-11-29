-- Email templates per conference (Phase 2, step 7a).
--
-- A template could belong to the platform or to an organisation. It can now
-- belong to one conference as well, and a conference can switch one email off
-- ("enabled" = false on its own row). The lookup takes the most specific level
-- that has the template: conference, then organisation, then platform. The
-- same three levels outreach_templates already has.
--
-- The old unique rule on (organisation, key, version) did not stop two
-- platform rows with the same key and version, because the organisation is
-- empty for them, and it would refuse a conference copy of an organisation
-- template. It is replaced by one rule per level.

ALTER TABLE public.notification_templates
  ADD COLUMN "conferenceId" UUID REFERENCES public.conferences(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.notification_templates
  ADD CONSTRAINT "notification_templates_conference_has_organization"
  CHECK ("conferenceId" IS NULL OR "organizationId" IS NOT NULL);

-- Stop with a clear message if existing rows would break the new rules, so a
-- rehearsal on a copy of production shows it before the real cutover does.
DO $$
DECLARE
  duplicates text;
BEGIN
  SELECT string_agg(format('%s v%s', key, version), ', ')
  INTO duplicates
  FROM (
    SELECT key, version FROM public.notification_templates
    WHERE "organizationId" IS NULL AND "conferenceId" IS NULL
    GROUP BY key, version HAVING count(*) > 1
  ) d;
  IF duplicates IS NOT NULL THEN
    RAISE EXCEPTION 'Platform email templates are stored twice: %', duplicates;
  END IF;
END $$;

DROP INDEX IF EXISTS public."notification_templates_organizationId_key_version_key";

CREATE UNIQUE INDEX "notification_templates_platform_key_version_key"
  ON public.notification_templates ("key", "version")
  WHERE "organizationId" IS NULL AND "conferenceId" IS NULL;
CREATE UNIQUE INDEX "notification_templates_organization_key_version_key"
  ON public.notification_templates ("organizationId", "key", "version")
  WHERE "organizationId" IS NOT NULL AND "conferenceId" IS NULL;
CREATE UNIQUE INDEX "notification_templates_conference_key_version_key"
  ON public.notification_templates ("conferenceId", "key", "version")
  WHERE "conferenceId" IS NOT NULL;
CREATE INDEX "notification_templates_conferenceId_key_isActive_idx"
  ON public.notification_templates ("conferenceId", "key", "isActive");
