-- Invented data in the shapes the Phase 1 audit found in production
-- (docs/redesign/SETTINGS_AUDIT.md, "What production holds"). No real names.
--
-- It is loaded when the database has only the migrations production has, so
-- it may use only the tables and columns that exist at the baseline. Each
-- Phase 2 step that adds a backfill adds the rows that backfill has to handle.

INSERT INTO organizations (id, slug, name, "updatedAt") VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'rehearsal-society', 'Rehearsal Society', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'rehearsal-institute', 'Rehearsal Institute', now());

-- Shape 1: fully set up. Every date, single blinding, a full fee schedule with
-- an early price and a one-country conversion. The registration deadline is
-- held twice with different values, as in production.
INSERT INTO conferences (
  id, "organizationId", slug, name, "authorJoinToken", status, "blindingMode",
  "cfpOpensAt", "cfpClosesAt", "biddingOpensAt", "biddingClosesAt", "reviewDueAt",
  "rebuttalDueAt", "decisionDueAt", "cameraReadyDueAt", "registrationDueAt",
  "reviewConfig", "feeSchedule", "updatedAt"
) VALUES (
  '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a2',
  'shape-full', 'Shape One: Fully Set Up', gen_random_uuid(), 'CFP_CLOSED', 'SINGLE',
  '2027-01-10 00:00', '2027-03-01 23:59', '2027-03-02 00:00', '2027-03-09 23:59', '2027-04-01 23:59',
  '2027-04-08 23:59', '2027-04-15 23:59', '2027-05-15 23:59', '2027-06-05 05:29',
  '{}',
  '{"currency": "USD", "matrix": {"REGULAR": {"EARLY": 12500, "REGULAR": 15000}, "STUDENT": {"EARLY": 7500, "REGULAR": 10000}}, "earlyBirdEndsAt": "2027-05-20T23:59:00.000Z", "domesticInrPerUsd": 95, "additionalPaperMinor": 5000, "registrationDeadlineAt": "2027-05-31T23:59:00.000Z"}',
  now()
);

-- Shape 2: partly set up. Four dates, double blinding, a fee schedule that
-- holds only a currency and zero fees.
INSERT INTO conferences (
  id, "organizationId", slug, name, "authorJoinToken", status, "blindingMode",
  "cfpOpensAt", "cfpClosesAt", "reviewDueAt", "decisionDueAt",
  "reviewConfig", "feeSchedule", "updatedAt"
) VALUES (
  '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a2',
  'shape-partial', 'Shape Two: Partly Set Up', gen_random_uuid(), 'CFP_OPEN', 'DOUBLE',
  '2027-02-01 00:00', '2027-08-01 23:59', '2027-09-01 23:59', '2027-09-15 23:59',
  '{}',
  '{"currency": "INR", "matrix": {"REGULAR": {"EARLY": 0, "REGULAR": 0}, "STUDENT": {"EARLY": 0, "REGULAR": 0}}}',
  now()
);

-- Shape 3: nothing configured, one track.
INSERT INTO conferences (id, "organizationId", slug, name, "authorJoinToken", status, "updatedAt")
VALUES (
  '00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a1',
  'shape-empty', 'Shape Three: Nothing Configured', gen_random_uuid(), 'CFP_OPEN', now()
);

-- Shape 4: nothing configured and no track at all.
INSERT INTO conferences (id, "organizationId", slug, name, "authorJoinToken", status, "updatedAt")
VALUES (
  '00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000a1',
  'shape-trackless', 'Shape Four: No Track', gen_random_uuid(), 'CFP_OPEN', now()
);

-- Shape 5: fully set up, with the column deadline earlier than the fee
-- schedule's, the opposite way round from shape 1.
INSERT INTO conferences (
  id, "organizationId", slug, name, "authorJoinToken", status, "blindingMode",
  "cfpOpensAt", "cfpClosesAt", "biddingOpensAt", "biddingClosesAt", "reviewDueAt",
  "rebuttalDueAt", "decisionDueAt", "cameraReadyDueAt", "registrationDueAt",
  "reviewConfig", "feeSchedule", "updatedAt"
) VALUES (
  '00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000a2',
  'shape-full-small', 'Shape Five: Fully Set Up, Small', gen_random_uuid(), 'CFP_OPEN', 'SINGLE',
  '2027-01-05 00:00', '2027-10-01 23:59', '2027-10-02 00:00', '2027-10-05 23:59', '2027-10-20 23:59',
  '2027-10-25 23:59', '2027-10-30 23:59', '2027-11-10 23:59', '2027-11-25 14:21',
  '{}',
  '{"currency": "USD", "matrix": {"REGULAR": {"EARLY": 200, "REGULAR": 200}, "STUDENT": {"EARLY": 100, "REGULAR": 100}}, "earlyBirdEndsAt": "2027-11-18T14:33:00.000Z", "domesticInrPerUsd": 95, "additionalPaperMinor": 500, "registrationDeadlineAt": "2027-11-28T14:33:00.000Z"}',
  now()
);

INSERT INTO tracks (id, "conferenceId", "organizationId", slug, name, "updatedAt") VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a2', 'main', 'Main Track', now()),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a2', 'main', 'Main Track', now()),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a1', 'main', 'Main Track', now()),
  ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000a2', 'main', 'Main Track', now());
