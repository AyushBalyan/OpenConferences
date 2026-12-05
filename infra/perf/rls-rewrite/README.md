# Rewriting the row-security rules

How migration `20261205090000_rls_checked_once_per_statement` was made and checked. Kept so the same rewrite can be made again, for instance on a branch whose rules differ.

| File          | What it does                                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `generate.py` | Reads the API role's rules from the local timing database (`infra/perf/local-perf-db.sh prepare`), rewrites the membership checks to run once per statement, and writes the `ALTER POLICY` statements and `pairs.json` |
| `pairs.json`  | Every rewritten expression beside its original                                                                                                                                                                         |
| `check.py`    | Compares each pair row by row, as owner, across people and contexts; any row where the two disagree is reported                                                                                                        |

```
python3 infra/perf/rls-rewrite/generate.py <output dir>
python3 infra/perf/rls-rewrite/check.py perf_local_test <output dir>/rls-pairs.json <scratch>.sql        # every row
python3 infra/perf/rls-rewrite/check.py release_test   <output dir>/rls-pairs.json <scratch>.sql 80 1   # 80 rows a table
```

Both scripts talk only to the local Postgres on 127.0.0.1:55432. The check runs inside a transaction that is rolled back.
