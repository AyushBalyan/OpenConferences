-- Non-payment (Phase 2, step 6c).
--
-- A registration still unpaid after its deadline and grace period is now
-- marked as overdue by a daily sweep, so organisers can see it. The paper is
-- withdrawn only where the conference has switched that on
-- (registration.withdrawUnpaidPapers). That setting is off for every existing
-- conference, which matches what happened before: the sweep that would have
-- withdrawn papers had no schedule and never ran.

ALTER TABLE public.registrations ADD COLUMN "overdueAt" TIMESTAMP(3);
CREATE INDEX "registrations_conferenceId_overdueAt_idx"
  ON public.registrations ("conferenceId", "overdueAt");
