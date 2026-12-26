-- A person's own affiliation and research fields, edited on Profile and
-- security in the new app. Organisers see the research fields when they
-- choose reviewers for a paper (decision D21). Until now research fields
-- existed only on reviewer invitations made through the bot API.
--
-- Both are new and empty for everyone, so nothing changes for existing people.

ALTER TABLE public.users
  ADD COLUMN "affiliation" TEXT,
  ADD COLUMN "researchFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
