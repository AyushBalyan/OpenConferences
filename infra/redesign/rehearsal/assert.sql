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
--    until their drop migration at cutover. The one exception is a key the
--    redesign adds inside the fee schedule ("localPrice", step 6b); every key
--    that was there before must be unchanged, and section 9 checks the new one.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(format('%s.%s', b.doc ->> 'slug', k.key), ', ')
  INTO problem
  FROM rehearsal.conferences_before b
  JOIN conferences c ON c.id = b.id
  CROSS JOIN LATERAL jsonb_each(b.doc) AS k(key, value)
  WHERE CASE
          WHEN k.key = 'feeSchedule' THEN (to_jsonb(c) -> k.key) - 'localPrice'
          ELSE to_jsonb(c) -> k.key
        END IS DISTINCT FROM k.value;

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

-- 6. Phases (step 3a): each existing conference gets one row per date it
--    already had, and no row for a phase whose module is off. The registration
--    deadline is the fee schedule's where it has one, whichever way round the
--    two stored values disagree. The old columns are untouched (section 2).
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(
           expected.slug || ' has [' || COALESCE(actual.summary, '') || ']', '; '
         )
  INTO problem
  FROM (VALUES
    ('shape-full',
     'SUBMISSION 2027-01-10 00:00..2027-03-01 23:59, REVIEW ..2027-04-01 23:59, '
     || 'AUTHOR_RESPONSE ..2027-04-08 23:59, DECISION ..2027-04-15 23:59, '
     || 'FINAL_VERSION ..2027-05-15 23:59, EARLY_PRICE ..2027-05-20 23:59, '
     || 'REGISTRATION ..2027-05-31 23:59'),
    ('shape-partial',
     'SUBMISSION 2027-02-01 00:00..2027-08-01 23:59, REVIEW ..2027-09-01 23:59, '
     || 'DECISION ..2027-09-15 23:59'),
    ('shape-empty', NULL),
    ('shape-trackless', NULL),
    ('shape-full-small',
     'SUBMISSION 2027-01-05 00:00..2027-10-01 23:59, REVIEW ..2027-10-20 23:59, '
     || 'AUTHOR_RESPONSE ..2027-10-25 23:59, DECISION ..2027-10-30 23:59, '
     || 'FINAL_VERSION ..2027-11-10 23:59, EARLY_PRICE ..2027-11-18 14:33, '
     || 'REGISTRATION ..2027-11-28 14:33')
  ) AS expected(slug, summary)
  JOIN conferences c ON c.slug = expected.slug
  LEFT JOIN LATERAL (
    SELECT string_agg(
             p.kind || ' ' || COALESCE(to_char(p."opensAt", 'YYYY-MM-DD HH24:MI'), '')
               || '..' || COALESCE(to_char(p."closesAt", 'YYYY-MM-DD HH24:MI'), ''),
             ', '
             ORDER BY array_position(ARRAY[
               'SUBMISSION', 'BIDDING', 'REVIEW', 'AUTHOR_RESPONSE', 'DECISION',
               'FINAL_VERSION', 'EARLY_PRICE', 'REGISTRATION'
             ], p.kind)
           ) AS summary
    FROM conference_phases p
    WHERE p."conferenceId" = c.id
  ) actual ON true
  WHERE actual.summary IS DISTINCT FROM expected.summary;

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Phases were not built as expected: %', problem;
  END IF;
END $$;

-- 7. Review forms (step 4a): every existing conference has exactly version 1,
--    the standard form, and every existing review is stamped with it.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM conferences c
  WHERE (SELECT count(*) FROM review_forms f
         WHERE f."conferenceId" = c.id AND f."version" = 1
           AND f."definition" = public.app_standard_review_form()) <> 1
     OR (SELECT count(*) FROM review_forms f WHERE f."conferenceId" = c.id) <> 1;
  IF problem > 0 THEN
    RAISE EXCEPTION '% conference(s) do not have exactly the standard form as version 1', problem;
  END IF;

  SELECT count(*) INTO problem FROM reviews WHERE "formVersion" <> 1;
  IF problem > 0 THEN
    RAISE EXCEPTION '% existing review(s) were not stamped with form version 1', problem;
  END IF;
END $$;

-- 8. Payment accounts (step 8b): an organisation gets one account only if it
--    takes registrations or has taken a payment; its registration conferences
--    point at it; no secret is stored.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM conferences c
  WHERE ('registration' = ANY (c.modules)) <> (c."paymentAccountId" IS NOT NULL);
  IF problem > 0 THEN
    RAISE EXCEPTION '% conference(s) have a payment account without registration, or the reverse', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM organizations o
  WHERE (SELECT count(*) FROM payment_accounts a WHERE a."organizationId" = o.id) > 1;
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation(s) were given more than one payment account', problem;
  END IF;

  SELECT count(*) INTO problem FROM payments WHERE provider = 'razorpay' AND "paymentAccountId" IS NULL;
  IF problem > 0 THEN
    RAISE EXCEPTION '% existing payment(s) were not tied to an account', problem;
  END IF;
END $$;

-- 9. Local price (step 6b): a fee schedule that held the older conversion
--    number now also holds it in the general form; the older key is kept; no
--    other fee schedule is touched.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM conferences
  WHERE jsonb_typeof("feeSchedule" -> 'domesticInrPerUsd') = 'number'
    AND "feeSchedule" ->> 'currency' = 'USD'
    AND "feeSchedule" -> 'localPrice' IS DISTINCT FROM jsonb_build_object(
          'country', 'IN', 'currency', 'INR', 'rate', "feeSchedule" -> 'domesticInrPerUsd');
  IF problem > 0 THEN
    RAISE EXCEPTION '% fee schedule(s) did not get the general local price', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM conferences
  WHERE "feeSchedule" ? 'localPrice' AND NOT ("feeSchedule" ? 'domesticInrPerUsd');
  IF problem > 0 THEN
    RAISE EXCEPTION '% fee schedule(s) were given a local price they never had', problem;
  END IF;
END $$;

-- 10. Email wording (step 7b): every existing organisation keeps, as its own
--     copy, exactly the wording the platform sent before; the platform itself
--     now holds the neutral wording as version 3, and the reviewer invitation
--     as version 4.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM organizations o
  CROSS JOIN LATERAL (
    -- The newest active version of each email, as it was before the migrations.
    SELECT DISTINCT ON (t.key) t.key, t.subject, t."bodyHtml", t."bodyText"
    FROM rehearsal.platform_templates_before t
    ORDER BY t.key, t.version DESC
  ) before
  WHERE NOT EXISTS (
    SELECT 1 FROM notification_templates own
    WHERE own."organizationId" = o.id AND own."conferenceId" IS NULL
      AND own.key = before.key AND own."isActive"
      AND own.subject = before.subject AND own."bodyHtml" = before."bodyHtml"
      AND own."bodyText" IS NOT DISTINCT FROM before."bodyText"
  );
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation email(s) did not keep their earlier wording', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM notification_templates
  WHERE "organizationId" IS NULL AND "conferenceId" IS NULL AND "isActive"
    -- The reviewer invitation was reworded again in Phase 4 (decision D20), as version 4.
    -- Two assignment emails (decision D21) and the message to authors or reviewers
    -- (decision D22) were added then, also as version 4.
    AND version <> CASE
      WHEN key IN (
        'reviewer.invitation',
        'assignment.batch_notified',
        'assignment.released',
        'conference.message',
        'member.invitation'
      )
        THEN 4
      ELSE 3
    END;
  IF problem > 0 THEN
    RAISE EXCEPTION '% platform email(s) are active on a version other than the newest', problem;
  END IF;

  -- The reworded invitation reaches no organisation that holds its own copy.
  SELECT count(*) INTO problem
  FROM notification_templates
  WHERE "organizationId" IS NOT NULL AND key = 'reviewer.invitation' AND "isActive"
    AND "bodyHtml" LIKE '%{{greeting}}%';
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation invitation email(s) took the platform''s new wording', problem;
  END IF;
END $$;

-- 11. Outreach wording and invoice time zone (step 10b): existing
--     organisations keep their outreach wording; the platform holds the
--     neutral version 2; an organisation's invoice time zone only moves where
--     it has issued invoices, and then its conferences stay on UTC.
DO $$
DECLARE
  problem bigint;
BEGIN
  SELECT count(*) INTO problem
  FROM outreach_templates
  WHERE "organizationId" IS NULL AND "conferenceId" IS NULL AND "isActive" AND version <> 2;
  IF problem > 0 THEN
    RAISE EXCEPTION '% platform outreach template(s) are still active on an earlier version', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM outreach_templates
  WHERE "organizationId" IS NULL AND "isActive" AND (subject || "bodyHtml") ~* 'icamcds|fresi\.org';
  IF problem > 0 THEN
    RAISE EXCEPTION '% platform outreach template(s) still name one conference', problem;
  END IF;

  SELECT count(*) INTO problem
  FROM organizations o
  WHERE o."timeZone" <> 'UTC'
    AND NOT EXISTS (SELECT 1 FROM invoice_daily_counters i WHERE i."organizationId" = o.id);
  IF problem > 0 THEN
    RAISE EXCEPTION '% organisation(s) changed time zone without having issued invoices', problem;
  END IF;
END $$;
