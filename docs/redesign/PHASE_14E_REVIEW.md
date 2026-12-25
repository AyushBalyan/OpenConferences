# Phase 14E release review

## Result

The final production build passed all 69 Chromium scenarios in 6.6 minutes with two workers. Playwright exited successfully with no failed tests or teardown errors. The first release environment needed its local API origin corrected. An earlier run reported worker shutdown errors after the assertions completed. The clean result comes from a complete rerun against the final build.

Web unit tests (417), schema tests (102) and API configuration integration tests (14) passed. The production build, TypeScript, web lint and Git whitespace checks passed.

## Scope

The review used a production build of web-v2 and Chrome on the local Mac. An isolated PostgreSQL database, Redis database, MinIO bucket, API and worker served invented accounts. Payment checkout used test mode and email went to the local log adapter. Selected tests intercept responses to exercise failures and recovery.

| Area                     | Coverage                                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Authors                  | Public link, account creation, draft recovery, PDF submission, receipt, revision, response, withdrawal, registration, checkout and final upload |
| Reviewers                | Invitation, onboarding, decline, autosave, submission and edits                                                                                 |
| Chairs                   | Overview, analytics, CSV download, assignment, release, reminders, invitations and decisions                                                    |
| Organisers               | People, registration, refunds, deadlines, review forms, fees, tracks, appearance, integrations, audit history and outreach                      |
| Organisation admins      | Conference creation, organisation profile and non-admin restrictions                                                                            |
| Multiple roles           | Role labels, papers, reviews and navigation during slow requests                                                                                |
| Public and account pages | Product tour, legal navigation, recovery, session expiry, verification codes, account changes and error states                                  |

## Findings

- At 320 px, a greeting and long date obscured the current location. The compact header now shows the page name and a shorter date. The conference selector uses the full available row.
- Navigation measured while the mobile drawer was closed could produce a zero-height highlight. Mobile now paints the current row directly and the desktop highlight updates when the menu resizes. A conference’s chosen accent and foreground are used together for the active item.
- The first run exposed ambiguous test targets in the people filter, conference title and integration confirmation. Each check now locates the intended control. The slow-navigation test holds the request before production prefetch can cache it.
- The public tour test now checks cycling, pause, replay, manual selection and reduced motion.

## Local performance sample

One unthrottled Chrome navigation per route and width, with a separate browser context for each width. Values below are the largest contentful paint observed during the initial sample after load and font readiness. The measurements describe the local environment. They do not predict production percentiles.

| Page               | 1360 px | 375 px |
| ------------------ | ------: | -----: |
| Welcome            |  236 ms | 756 ms |
| Sign in            |  552 ms | 548 ms |
| Create account     |  524 ms | 512 ms |
| Privacy            |   72 ms |  60 ms |
| Terms              |   48 ms |  44 ms |
| Component showcase |  592 ms | 588 ms |

Cumulative layout shift stayed below 0.001 in these samples. The production build reported 102 kB of shared first-load JavaScript. No page-level horizontal overflow was observed on the six sampled role views at 320, 375 or 1360 px.

## Before deployment

Follow [CUTOVER.md](CUTOVER.md). Validate production-like data volumes, the actual payment and mail providers, Safari and Firefox, physical devices, native zoom and screen-reader output. No production data or external delivery was used for this review.
