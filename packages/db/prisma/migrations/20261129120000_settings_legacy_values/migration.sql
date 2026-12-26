-- Existing conferences keep today's behaviour as explicit settings
-- (Phase 2, step 2b).
--
-- The limit on papers per corresponding author used to be a fixed 2 in code.
-- It is now a setting whose product default is "no limit". Every conference
-- that exists today was running with 2, so 2 is written into each of them.
--
-- The column default is set to the same value on purpose. A conference created
-- through the API is given an empty settings object and so gets the product
-- defaults. Any other row (a test fixture, or code merged from `main` before
-- cutover) still gets the behaviour it was written for. The default goes back
-- to '{}' after cutover; it is listed in docs/redesign/CUTOVER.md.

UPDATE "conferences"
SET "settings" = "settings" || '{"submission.maxPapersPerCorrespondingAuthor": 2}'::jsonb
WHERE NOT ("settings" ? 'submission.maxPapersPerCorrespondingAuthor');

ALTER TABLE "conferences"
  ALTER COLUMN "settings" SET DEFAULT '{"submission.maxPapersPerCorrespondingAuthor": 2}';
