-- A place to keep settings (Phase 2, step 2a).
--
-- Each row stores only the settings it has changed from the default. The
-- defaults and the rules for each setting live in the settings registry in
-- packages/schemas, so an empty object means "everything as the registry says".
--
-- Nothing reads these columns for behaviour yet. The step that moves each
-- fixed value into a setting writes today's value into existing conferences.

ALTER TABLE "conferences" ADD COLUMN "settings" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "organizations" ADD COLUMN "settings" JSONB NOT NULL DEFAULT '{}';
