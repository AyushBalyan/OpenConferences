-- Run after every migration has been applied to the fixture.
-- Each Phase 2 step that adds a backfill adds its assertions here.

-- 1. No fixture row was lost or duplicated.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(format('%s: %s before, %s after', b.name, b.rows, a.rows), '; ')
  INTO problem
  FROM rehearsal.row_counts_before b
  JOIN (
    SELECT 'organizations' AS name, count(*) AS rows FROM organizations
    UNION ALL SELECT 'conferences', count(*) FROM conferences
    UNION ALL SELECT 'tracks', count(*) FROM tracks
  ) a USING (name)
  WHERE a.rows <> b.rows;

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Row counts changed: %', problem;
  END IF;
END $$;

-- 2. Every column a conference had before still holds the same value.
--    Columns added by the redesign are ignored here; old columns must not move
--    until their drop migration at cutover.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT string_agg(format('%s.%s', b.doc ->> 'slug', k.key), ', ')
  INTO problem
  FROM rehearsal.conferences_before b
  JOIN conferences c ON c.id = b.id
  CROSS JOIN LATERAL jsonb_each(b.doc) AS k(key, value)
  WHERE to_jsonb(c) -> k.key IS DISTINCT FROM k.value;

  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Existing conference columns changed: %', problem;
  END IF;
END $$;
