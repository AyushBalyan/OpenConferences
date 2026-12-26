# Phase 15B — production backup rehearsal

## December 26 follow-up — ICAMCDS-2026 completed

**The upgrade passed.** The 22:00 IST archive already contained 86 successful migrations. On a private PostgreSQL 17.6 Unix socket, restored public, billing_internal and pgboss, applied 22 additions against candidate `3e7efa5`, and verified 108 checksums and a no-op repeat. Original column fingerprints matched across 50 logical tables with the same exclusions as below. No external services ran. The temporary cluster was removed.

- ICAMCDS-2026 remained COMPLETED with 123 registrations (86 pending, 31 paid, six cancelled). Its 31 invoices remained linked. No pending unrevoked reviewer invitations, queued or running invitation batches, or preparing or queued reminder digests remained.
- A rolled-back SQL simulation under the worker role at snapshot time with default seven-day grace selected zero ICAMCDS registrations. The 86 pending registrations include 16 camera-ready papers. Only two candidates remained, both in `test-conf-2`. Verify the test conference's intended status before release. No automatic withdrawals are enabled by default.
- The registration list still derives overdue counts from unpaid status and past deadline independently of the worker. Treat these as historical records for completed conferences. Do not clear or reclassify them for migration.
- Of the 15 drafts with missing affiliations, 13 are now in the completed conference. Test correction on the two open-conference drafts. The migration does not reopen closed submissions.

## December 25 original rehearsal

**Database upgrade passed on this snapshot. Hold production promotion.** The first overdue sweep and incomplete author affiliations need acceptance testing. Refresh the backup before cutover.

## Scope and isolation

- Candidate `redesign@3e7efa5`, production code baseline `main@0110b6f`. Source archive `oc-20261225-220001.dump` dated 25 December 2026 at 22:00:01 IST. The source remained read-only.
- PostgreSQL 17.6 matched the source. Restored public and pgboss into a private throwaway cluster with no TCP listener and a restricted Unix socket. Recreated local roles, retained grants and policies, and used a local restore owner. No live credentials were used to connect. No application, job consumer, payment provider or mail delivery was started.
- Excluded managed Supabase service schemas, hosted role attributes and infrastructure. File checks cover database references only. No object storage was contacted. All scratch databases, snapshots, temporary dumps and logs were removed after shutdown.

## Migration and recovery evidence

| Check               | Result                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source history      | 84 successful migrations, three historical rolled-back attempts, zero unresolved. All successful checksums matched.                                                                                                                                                                                                                   |
| Production catch-up | Applied the two December 26 migrations for invoice presence and conference closure first. All 15 closure triggers enabled.                                                                                                                                                                                                            |
| Redesign            | 22 additional migrations applied, 108 successful checksums matched, status current. A repeat deploy had no pending work.                                                                                                                                                                                                              |
| Integrity           | 152 validated foreign keys, zero invalid indexes. No existing migration SQL was altered.                                                                                                                                                                                                                                              |
| Model drift         | Compared database-to-model output before and after the 22 additions. The only extra proposed changes remove the legacy users.organizationId column and foreign key. Retain them through rollback. One legacy value has matching membership. Never apply the generated diff.                                                           |
| Recovery            | Cloned the original restore and rechecked 84-migration data. Separately reconstructed the 86-migration checkpoint from that restore with the two SQL files and their successful ledger entries from the Prisma run. Dumped it, restored into another database, verified records and triggers, and successfully replayed to 108 again. |

Local elapsed times were 1.75 s for the initial schema-filtered restore, 4.26 s for catch-up and 3.12 s for the redesign CLI sequence including predeploy, status and diff. The reconstructed checkpoint took 1.53 s to dump and 1.80 s to restore. Replay took 3.58 s. The tests used an idle local server and isolated Prisma CLI schema copies. They do not measure hosted locks, production outage, network transfer, real traffic or provider recovery.

## Reconciliation

Compared counts and sorted SHA-256 row fingerprints across 50 original logical tables, including the pg-boss parent tables. Compared original columns only, excluding the deliberate localPrice addition inside feeSchedule. Checked migration history and the two template tables separately. Fingerprints matched the source at 86, at 108, after no-op deployment, after rollback probes and after recovery and replay.

| Area                | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity            | 516 users, 421 memberships, two organisations, six conferences, six distinct submit tokens. No missing legacy organisation memberships.                                                                                                                                                                                                                                                                                     |
| Conference setup    | All six module sets matched the original configuration. All 24 phase rows matched the expected conferences, kinds and dates. Review form version 1 and existing review assignments to that form passed. The legacy submission limit, fee conversion and invoice timezone checks passed.                                                                                                                                     |
| Papers              | 254 papers, 840 authorships, 342 versions, 408 file assets, 214 reviews and 216 decisions. No duplicate per-kind version numbers, missing or mismatched current versions, or version-to-file tenant mismatches.                                                                                                                                                                                                             |
| Billing             | 127 registrations including 33 paid, 88 pending and six cancelled. All 36 payments retained amounts, currencies and statuses and mapped to the right account. One payment account. All 33 captures matched invoices and receipt log entries. No duplicate invoice numbers within an organisation. API-role invoice lookups agreed on all 36 payments.                                                                       |
| Templates and queue | Notification templates grew from 46 to 134 and outreach templates from three to 12. Original template content retained, existing organisation activation flags unchanged. All 6,874 jobs in this snapshot were completed. No live backlog replay was exercised.                                                                                                                                                             |
| Access              | Three new tables enforce row-level security. No-context API queries returned zero rows. Across 430 distinct non-platform user, organisation and role combinations in each context, foreign-organisation probes returned zero rows. Worker reads returned 24 phases, six forms and one account. Anonymous and authenticated roles lacked invoice helper access. These tests cover database policies, not every API endpoint. |

| Payment status | Count | Total in major units |
| -------------- | ----: | -------------------: |
| INR captured   |    29 |           216,315.00 |
| USD captured   |     4 |               450.00 |
| INR failed     |     2 |            14,250.00 |
| USD failed     |     1 |               125.00 |

Failed attempts are excluded from captured totals. There were no refund examples in this archive.

## Before release

1. **Finance and operations** — All 88 pending registrations had zero stored amount due and were past the default seven-day grace period at backup time. A transaction simulating the flag-only worker update affected 88 rows and was rolled back. The migration itself set zero overdue flags. Automatic withdrawal defaults to false. Confirm the deployed grace period and intended treatment of unpriced registrations before enabling the sweep. Do not assume these are outstanding debts. Keep automatic withdrawal off. The affected papers included 16 camera-ready papers.
2. **Author workflow** — 15 of 24 drafts lacked affiliations on 18 authorship rows, including 15 corresponding authors. Validate correction and resubmission on staging without inventing data or modifying submitted papers.
3. **Release engineering** — A transactional closure rejected a paper edit and rolled back cleanly. Still test concurrent closure, real worker queues, old and new binaries against the expanded schema, signed file access, refunds, delayed callbacks and hosted role behaviour in staging. Rehearse recovery with post-snapshot writes. A restore alone cannot reverse external effects.
4. **Cutover** — Repeat preflight on a fresh isolated copy, compare with the migration ledger for the actual release, verify backup recovery and financial totals, and obtain operations and finance sign-off before promotion.
