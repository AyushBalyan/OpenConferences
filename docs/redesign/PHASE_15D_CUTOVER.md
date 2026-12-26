# Phase 15D — direct cutover preflight

On 26 December 2026 the release owner chose to skip hosted staging and requested the earliest safe window. The local acceptance limitations in [15C](PHASE_15C_ACCEPTANCE.md) still apply. No production promotion is recorded here.

## Recovery point and release evidence

- The 22:49:02 IST backup restored on isolated PostgreSQL 17.6. Both test-conf-2 and icamcds-2026 were COMPLETED. All 3,816 jobs in the snapshot were completed. Repeat the backup and queue check after write freeze.
- The production predeploy SQL and migration command took the local restore from 86 to 108 successful migrations with zero unresolved. Captured INR 216,315 and USD 450 remained unchanged. 33 invoices remained. The 88 pending registrations belonged to completed conferences. Zero open-conference candidates remained. One draft on an open conference lacked an affiliation.
- API health matched main 0110b6f8903cd8fa827dc65af4b1f9c2c58ff221. Redis and PostgreSQL were ready. GitHub production deployment 8860164571 reported success for the same SHA.
- [Promotion 51935402312](https://github.com/AyushBalyan/OpenConferences/actions/runs/51935402312) recorded API sha256:c8dc533ba3fd2e4efe8cdf644d2f9b6f1dc24f570c7fbd5d23a85f5125cd401d and worker sha256:9f1c3396b3e8826259d3bcbe66ddf1ec996f8819d7b1a6dd0db8e54d6544457e. These are previous artifacts. Do not assume they support the expanded schema.

## Before merging

Confirm PR checks, web-v2 production configuration and alias rollback target, worker identity, maintenance control and payment callback handling. Verify a compatible recovery build before migration. Follow [the cutover sequence](PRODUCTION_RELEASE_PLAN.md#phase-15d--controlled-cutover). Keep the existing client from publishing over the redesign during the switch. A main push can automatically run migrations and restart services.
