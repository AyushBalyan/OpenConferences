-- A local price for one country (Phase 2, step 6b).
--
-- Fees could be converted for payers in one named country into one named
-- currency, and both names were written into the code. The fee schedule now
-- says it itself: "localPrice" holds the country, the currency its payers are
-- charged in, and how many units of that currency one unit of the conference
-- currency costs.
--
-- This is one of the two places allowed to name that country and currency
-- (decision D17, point 5): it turns the old key into the general one for the
-- conferences that have it. The old key is left in place for the current web
-- app, which still reads and writes it.

UPDATE public.conferences
SET "feeSchedule" = "feeSchedule" || jsonb_build_object(
  'localPrice',
  jsonb_build_object(
    'country', 'IN',
    'currency', 'INR',
    'rate', "feeSchedule" -> 'domesticInrPerUsd'
  )
)
WHERE jsonb_typeof("feeSchedule") = 'object'
  AND "feeSchedule" ->> 'currency' = 'USD'
  AND jsonb_typeof("feeSchedule" -> 'domesticInrPerUsd') = 'number'
  AND NOT ("feeSchedule" ? 'localPrice');
