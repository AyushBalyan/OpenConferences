-- Module switches per conference (Phase 2, step 5a).
--
-- "modules" lists the optional features that are on for a conference. The
-- names and rules live in the module registry in packages/schemas.
--
-- The column default is everything a conference could already do, so a row
-- created any way other than through the API (a test fixture, or code merged
-- from `main` before cutover) behaves as it always did. A conference created
-- through the API is given the product default instead. The column default
-- becomes empty after cutover; see docs/redesign/CUTOVER.md.
--
-- Reviewer bidding and conflict declaration were switched off in code for
-- everyone, so no existing conference gets them.

ALTER TABLE "conferences"
  ADD COLUMN "modules" TEXT[] NOT NULL DEFAULT ARRAY[
    'authorResponse', 'revisions', 'finalVersions', 'registration', 'studentRate',
    'multipleTracks', 'outreach', 'integrations', 'reminderDigests'
  ]::TEXT[];

-- Existing conferences: on only where the feature is really set up or in use.
UPDATE "conferences" c
SET "modules" = array_remove(ARRAY[
  'authorResponse',
  'revisions',
  'finalVersions',
  -- Registration needs a fee table. Without one, accepting a paper fails today.
  CASE WHEN c."feeSchedule" ? 'matrix' THEN 'registration' END,
  CASE WHEN c."feeSchedule" ? 'matrix' THEN 'studentRate' END,
  CASE WHEN (SELECT count(*) FROM "tracks" t WHERE t."conferenceId" = c.id) > 1
       THEN 'multipleTracks' END,
  'outreach',
  CASE WHEN EXISTS (SELECT 1 FROM "api_integrations" a WHERE a."conferenceId" = c.id)
       THEN 'integrations' END,
  'reminderDigests'
]::TEXT[], NULL);
