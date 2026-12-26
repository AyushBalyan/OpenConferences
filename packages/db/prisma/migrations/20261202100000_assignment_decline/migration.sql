-- A reviewer can say they cannot review an assigned paper, with a reason
-- (decision D21). The assignment's status becomes DECLINED, which until now
-- only a paper's withdrawal set; the two are told apart by these columns,
-- which a withdrawal leaves empty.
--
-- Both are new and empty for every assignment, so nothing changes for
-- existing ones.

ALTER TABLE public.reviewer_assignments
  ADD COLUMN "declinedAt" TIMESTAMP(3),
  ADD COLUMN "declineReason" TEXT;
