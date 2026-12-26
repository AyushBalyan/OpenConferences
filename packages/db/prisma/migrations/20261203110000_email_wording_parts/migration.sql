-- An organisation can now reword an email as plain text, without HTML. The
-- text it typed is kept beside the email built from it, so it can be edited
-- again. Every existing row has none.
ALTER TABLE public.notification_templates ADD COLUMN "parts" jsonb;
