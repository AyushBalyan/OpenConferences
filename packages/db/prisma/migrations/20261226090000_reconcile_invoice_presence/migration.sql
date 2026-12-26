BEGIN;

-- Reconciliation has no tenant session. Expose only invoice existence to the API.
CREATE SCHEMA IF NOT EXISTS billing_internal;
REVOKE ALL ON SCHEMA billing_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA billing_internal TO openconferences_api;

CREATE FUNCTION billing_internal.invoice_issued(payment_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.invoices i WHERE i."paymentId" = payment_id);
$$;

REVOKE ALL ON FUNCTION billing_internal.invoice_issued(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_internal.invoice_issued(uuid) TO openconferences_api;

COMMIT;
