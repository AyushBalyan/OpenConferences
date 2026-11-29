-- Taken after the fixture is loaded and before the redesign migrations run.
-- assert.sql compares against it.
CREATE SCHEMA rehearsal;

CREATE TABLE rehearsal.conferences_before AS
SELECT id, to_jsonb(c) - 'updatedAt' AS doc FROM conferences c;

CREATE TABLE rehearsal.row_counts_before AS
SELECT 'organizations' AS name, count(*) AS rows FROM organizations
UNION ALL SELECT 'conferences', count(*) FROM conferences
UNION ALL SELECT 'tracks', count(*) FROM tracks;
