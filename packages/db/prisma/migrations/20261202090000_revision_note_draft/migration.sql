-- The note an author writes about a revision ("what changed") is saved as it
-- is typed in the new app, before the revised PDF is uploaded. Until now the
-- note existed only on the uploaded version, so closing the page lost it.
--
-- The draft is kept on the paper and cleared when the revision is uploaded,
-- where it becomes the note of that version as before. New and empty for
-- every paper, so nothing changes for existing ones.

ALTER TABLE public.papers
  ADD COLUMN "revisionNoteDraft" TEXT;
