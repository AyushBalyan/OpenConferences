BEGIN;
-- Protect writes outside the dashboard too (invitation links and integration keys).
-- A share lock serializes concurrent submissions with the lifecycle transition.
CREATE FUNCTION public.oc_require_open_conference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  IF TG_TABLE_NAME = 'paper_versions' THEN
    SELECT "conferenceId" INTO cid FROM public.papers WHERE id = NEW."paperId";
  ELSIF TG_TABLE_NAME = 'student_verifications' THEN
    SELECT "conferenceId" INTO cid FROM public.registrations WHERE id = NEW."registrationId";
  ELSE
    cid := NEW."conferenceId";
  END IF;
  PERFORM 1 FROM public.conferences WHERE id = cid AND "deletedAt" IS NULL
    AND status NOT IN ('COMPLETED','ARCHIVED') FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conference closed for changes' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.oc_require_open_conference() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['papers','review_rounds','reviewer_assignments','reviews',
    'rebuttals','decisions','bids'] LOOP
    EXECUTE format('CREATE TRIGGER require_open BEFORE INSERT OR UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.oc_require_open_conference()',t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['paper_versions','registrations','student_verifications',
    'reviewer_invitation_batches','reviewer_reminder_digests','outreach_campaigns'] LOOP
    EXECUTE format('CREATE TRIGGER require_open BEFORE INSERT ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.oc_require_open_conference()',t);
  END LOOP;
END;
$$;
CREATE TRIGGER require_open BEFORE INSERT OR UPDATE ON public.reviewer_invitations
  FOR EACH ROW WHEN (NEW.status IN ('PENDING','ACCEPTED') AND NEW."revokedAt" IS NULL)
  EXECUTE FUNCTION public.oc_require_open_conference();

CREATE FUNCTION public.oc_close_conference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.reviewer_invitations SET "revokedAt"=now(), "updatedAt"=now(),version=version+1
    WHERE "conferenceId"=NEW.id AND status='PENDING' AND "revokedAt" IS NULL;
  UPDATE public.reviewer_invitation_batches SET status='CANCELLED',"inputEncrypted"='', "updatedAt"=now()
    WHERE "conferenceId"=NEW.id AND status IN ('QUEUED','RUNNING');
  UPDATE public.reviewer_reminder_digests SET status='CANCELLED',error='Conference closed'
    WHERE "conferenceId"=NEW.id AND status IN ('PREPARING','QUEUED');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.oc_close_conference() FROM PUBLIC;
CREATE TRIGGER close_conference AFTER UPDATE OF status ON public.conferences
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('COMPLETED','ARCHIVED'))
  EXECUTE FUNCTION public.oc_close_conference();
COMMIT;
