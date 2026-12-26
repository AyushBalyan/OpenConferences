-- Payment accounts (Phase 2, step 8b).
--
-- Until now there was one payment account for the whole deployment, held as
-- keys in the server environment. A payment account is a row that belongs to
-- an organisation: which provider, test or live, and the public key the
-- checkout is opened with. A conference points at the account it takes money
-- with, and every payment records the account it was taken with, so a refund
-- or a reconciliation always goes back to the same one.
--
-- Secret keys are NOT stored here. They stay in the server environment until
-- Phase 5 adds encrypted storage and the screen where an organisation
-- connects its own account. Until then every account stands for those keys.

CREATE TABLE public.payment_accounts (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "organizationId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "provider" TEXT NOT NULL,
  "mode" TEXT NOT NULL CHECK ("mode" IN ('TEST', 'LIVE')),
  "label" TEXT,
  "publicKeyId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "payment_accounts_organizationId_provider_mode_key"
  ON public.payment_accounts ("organizationId", "provider", "mode");

ALTER TABLE public.payment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_accounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_accounts FROM PUBLIC;
-- The API only reads accounts in this phase. Connecting one comes in Phase 5.
REVOKE ALL ON public.payment_accounts FROM openconferences_api;
GRANT SELECT ON public.payment_accounts TO openconferences_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_accounts TO openconferences_worker;

CREATE POLICY payment_accounts_api_select ON public.payment_accounts
  FOR SELECT TO openconferences_api
  USING (
    public.app_user_in_org("organizationId")
    AND public.app_org_context_matches("organizationId")
  );
CREATE POLICY payment_accounts_worker_all ON public.payment_accounts
  FOR ALL TO openconferences_worker USING (true) WITH CHECK (true);

ALTER TABLE public.conferences
  ADD COLUMN "paymentAccountId" UUID REFERENCES public.payment_accounts(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE public.payments
  ADD COLUMN "paymentAccountId" UUID REFERENCES public.payment_accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "payments_paymentAccountId_idx" ON public.payments ("paymentAccountId");

-- Existing data: one account per organisation that takes registrations or has
-- ever taken a payment. It stands for the keys in the server environment.
INSERT INTO public.payment_accounts ("organizationId", "provider", "mode", "label")
SELECT o.id, 'razorpay', 'LIVE', 'Platform account'
FROM public.organizations o
WHERE EXISTS (
        SELECT 1 FROM public.conferences c
        WHERE c."organizationId" = o.id AND 'registration' = ANY (c."modules")
      )
   OR EXISTS (SELECT 1 FROM public.payments p WHERE p."organizationId" = o.id)
ON CONFLICT ("organizationId", "provider", "mode") DO NOTHING;

UPDATE public.conferences c
SET "paymentAccountId" = a.id
FROM public.payment_accounts a
WHERE a."organizationId" = c."organizationId"
  AND a."provider" = 'razorpay' AND a."mode" = 'LIVE'
  AND 'registration' = ANY (c."modules");

UPDATE public.payments p
SET "paymentAccountId" = a.id
FROM public.payment_accounts a
WHERE a."organizationId" = p."organizationId"
  AND a."provider" = p."provider" AND a."mode" = 'LIVE';
