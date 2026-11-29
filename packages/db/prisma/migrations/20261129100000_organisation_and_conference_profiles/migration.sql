-- Profile fields for organisations and conferences (Phase 2, step 1).
--
-- An organisation gains who it is (legal name, address, tax number), how it
-- writes dates (time zone, locale) and how it signs email (contact address,
-- sender name). A conference gains its own contact address and website, an
-- optional time zone and locale that override the organisation's, and an
-- invoice prefix.
--
-- Nothing reads these columns yet, so existing rows behave exactly as before.
-- The steps that start reading them set the values existing rows need.

ALTER TABLE "organizations"
  ADD COLUMN "legalName" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "taxNumber" TEXT,
  ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN "contactEmail" TEXT,
  ADD COLUMN "senderName" TEXT;

ALTER TABLE "conferences"
  ADD COLUMN "contactEmail" TEXT,
  ADD COLUMN "websiteUrl" TEXT,
  ADD COLUMN "timeZone" TEXT,
  ADD COLUMN "locale" TEXT,
  ADD COLUMN "invoicePrefix" TEXT;
