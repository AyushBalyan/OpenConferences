-- Run after every migration has been applied to the fixture.
-- Each Phase 2 step that adds a backfill adds its assertions here.

-- 1. No fixture row was lost or duplicated.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(format('%s: %s before, %s after', b.name, b.rows, a.rows), '; ')
  INTO problem
  FROM rehearsal.row_counts_before b
  JOIN (
    SELECT 'organizations' AS name, count(*) AS rows FROM organizations
    UNION ALL SELECT 'conferences', count(*) FROM conferences
    UNION ALL SELECT 'tracks', count(*) FROM tracks
  ) a USING (name)
  WHERE a.rows <> b.rows;

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Row counts changed: %', problem;
  END IF;
END $$;

-- 2. Every column a conference had before still holds the same value.
--    Columns added by the redesign are ignored here; old columns must not move
--    until their drop migration at cutover.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(format('%s.%s', b.doc ->> 'slug', k.key), ', ')
  INTO problem
  FROM rehearsal.conferences_before b
  JOIN conferences c ON c.id = b.id
  CROSS JOIN LATERAL jsonb_each(b.doc) AS k(key, value)
  WHERE to_jsonb(c) -> k.key IS DISTINCT FROM k.value;

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Existing conference columns changed: %', problem;
  END IF;
END $$;

-- 3. Profiles (step 1): every existing organisation has a time zone and a
--    locale, and no existing row was given a profile it did not have.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM organizations
  WHERE "timeZone" <> 'UTC' OR locale <> 'en'
     OR "legalName" IS NOT NULL OR address IS NOT NULL OR "taxNumber" IS NOT NULL
     OR "contactEmail" IS NOT NULL OR "senderName" IS NOT NULL;
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation(s) were given profile values by a migration', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM conferences
  WHERE "contactEmail" IS NOT NULL OR "websiteUrl" IS NOT NULL OR "timeZone" IS NOT NULL
     OR locale IS NOT NULL OR "invoicePrefix" IS NOT NULL;
  IF problem > 0 THEN
    RAISE EXCEPTION '% conference(s) were given profile values by a migration', problem;
  END IF;
END $$;

-- 4. Settings (steps 2a and 2b): every existing conference is given exactly
--    the values it was already running with, and nothing else. Organisations
--    start empty.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM conferences
  WHERE settings <> '{"submission.maxPapersPerCorrespondingAuthor": 2}'::jsonb;
  IF problem > 0 THEN
    RAISE EXCEPTION '% conference(s) do not hold exactly the settings they ran with before', problem;
  END IF;

  SELECT count(*) INTO problem FROM organizations WHERE settings <> '{}'::jsonb;
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation(s) were given settings by a migration', problem;
  END IF;
END $$;

-- 5. Modules (step 5a): each existing conference keeps what it could really
--    do. Registration and the student rate only where a fee table exists;
--    several tracks and integrations only where they are in use; bidding and
--    conflict declaration for nobody, as before.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(c.slug || ' has ' || array_to_string(c.modules, ','), '; ')
  INTO problem
  FROM conferences c
  JOIN (VALUES
    ('shape-full',       ARRAY['authorResponse','revisions','finalVersions','registration','studentRate','outreach','reminderDigests']),
    ('shape-partial',    ARRAY['authorResponse','revisions','finalVersions','registration','studentRate','outreach','reminderDigests']),
    ('shape-empty',      ARRAY['authorResponse','revisions','finalVersions','outreach','reminderDigests']),
    ('shape-trackless',  ARRAY['authorResponse','revisions','finalVersions','outreach','reminderDigests']),
    ('shape-full-small', ARRAY['authorResponse','revisions','finalVersions','registration','studentRate','outreach','reminderDigests'])
  ) AS expected(slug, modules) ON expected.slug = c.slug
  WHERE c.modules <> expected.modules::text[];

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Modules were not backfilled as expected: %', problem;
  END IF;
END $$;
