# Ferna visual roadmap

Audit baseline [8c767c3](https://github.com/AyushBalyan/OpenConferences/commit/8c767c39008a895824dec81bcdbf2e2be25ca105) on `redesign`. This tracks the visual work within [product Phase 4](PLAN.md#phase-4-new-frontend). The phase numbers below follow the design iterations. The product plan, [decisions](DECISIONS.md) and [cutover criteria](CUTOVER.md) still apply.

**Phase 14E passed local release review.** See the [test results and deployment checks](PHASE_14E_REVIEW.md).

## Completed preview feedback

- [x] Verify email automatically on the sixth digit. Use a positive confirmation and keep a route back to sign-in without asking for a used code.
- [x] Keep the submitted credentials in memory for the automatic sign-in attempt. Test the successful flow and simulated sign-in failure. The original invalid-password response was not reproduced.
- [x] Store the required affiliation at sign-up, use it on new drafts and require affiliations for every author before submission.
- [x] Label each published paper file by kind and stored version number. Show names, affiliations and email addresses in the staff sheet and full paper view for chairs, organisers and organisation or platform admins.

## What is in place

Implemented means the primary surface exists in [web-v2](../../apps/web-v2/src). Partial means a named part of the journey still needs a design pass. Verify means the current design may be sufficient, but the state needs a browser check. No row represents release approval.

| Design phase | Current coverage                                                                                                                  | Remaining work                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1            | Implemented. Conference shell, Submissions, filters and paper sheet                                                               | Verify return focus, selected row and filter retention after opening the full paper.               |
| 2            | Implemented. Reviews, assignments, reviewer workload and Decisions                                                                | Evidence, release confirmation and batch retries implemented in 13.                                |
| 3            | Implemented. Overview, Analytics and interactive activity charts                                                                  | Role-aware reports, partial totals and CSV exports implemented in 13.                              |
| 4            | Implemented. Registration list, student proof, finance and author checkout progress                                               | Payment recovery and exceptions implemented in 11C and 13. Verify live providers separately.       |
| 5            | Implemented. Messages, People and Settings workspaces                                                                             | Editors and administration implemented in Phase 12.                                                |
| 6            | Implemented. My papers, submission, My reviews and review form                                                                    | Partial. Invitation entry and the paper lifecycle in 10 and 11.                                    |
| 7            | Implemented. Home, Updates, conference creation, account and organisation shell                                                   | Organisation and account details implemented in 12D.                                               |
| 8            | Implemented. Shared controls, motion preferences and accessibility improvements                                                   | Verify cross-screen consistency in 14.                                                             |
| 9A–9E        | Implemented. Landing page, interactive preview, illustrated account entry, keynote hero, roles, process, campus footer and motion | Verify public route availability and keep a regression check for the final illustration placement. |
| 10A          | Implemented. Illustrated account recovery and email code entry                                                                    | Invitation return paths covered in 10C.                                                            |
| 10B          | Implemented. Public submission links, account handoff and first draft                                                             | Check upcoming and closed states when testing conference deadlines.                                |
| 10C          | Implemented. Reviewer invitation, first visit, acceptance, decline and pending invitations on Home                                | Verify grouped invitations with multiple conferences.                                              |

## Recommended next phases

### 10 · Public entry, invitations and recovery · High

- **10A · Recover an account · Implemented.** Sign-in, creation, recovery requests, email confirmation and password reset share [AccountEntry](../../apps/web-v2/src/flow/account-entry.tsx). Incomplete and used links offer a fresh request. The original destination is remembered for one hour in the requesting tab. Opening an email on a different device or in a separate tab without that state returns the user to Home after sign-in. [Browser tests](../../e2e-redesign/account.spec.ts) cover reset, validation, return to the intended page and link reuse.
- **10B · Join a conference · Implemented.** The illustrated [submission page](../../apps/web-v2/src/app/submit/%5Btoken%5D/page.tsx) shows the organiser, deadline with time zone and preparation checklist. The conference stays visible during sign-in and verification. Returning authors can start directly or switch accounts. The [first draft](../../apps/web-v2/src/flow/submit-form.tsx) identifies the corresponding author and explains when saving starts. Replaced, unavailable, upcoming and closed links each offer a next step. [Browser coverage](../../e2e-redesign/submit-flow.spec.ts) follows the handoff through submission and account switching.
- **10C · Answer an invitation · Implemented.** The [invitation](../../apps/web-v2/src/invitation/invitation.tsx), profile setup and [decline](../../apps/web-v2/src/invitation/decline.tsx) use dedicated letter, manuscript and postbox artwork. Shared links keep the invited-address reminder across authentication. Reviewers can switch accounts, see other conferences accepted together and open My reviews. [Home](../../apps/web-v2/src/shell/pending-invitations.tsx) keeps each answer separate and confirms declines. [Browser coverage](../../e2e-redesign/invitations.spec.ts) includes both entry routes and cancellation.

**Ready when** a new reviewer can reach My reviews from an invitation, an author can resume the right conference after authentication, and a failed link provides a safe next step on phone and desktop. Check the email-link redirects in [next.config.mjs](../../apps/web-v2/next.config.mjs).

### 11 · Paper follow-up and reviewer completion · High

- **11A · Full paper · Implemented.** The [paper page](../../apps/web-v2/src/papers/paper-page.tsx) puts the next available author task and its local deadline first. The section navigator follows role and conference settings. Checked manuscript versions remain accessible alongside the work. Deep links focus the relevant section.
- **11B · After submission · Implemented.** Reopen the [receipt](../../apps/web-v2/src/flow/paper.tsx) and copy its number from My papers. Paper shortcuts open the relevant section and review alerts jump to released comments. Revision notes save in sequence with retry, response drafts indicate local storage, and interrupted uploads keep the selected PDF for another attempt. Withdrawn papers retain their receipt.
- **11C · Implemented.** [Registration](../../apps/web-v2/src/papers/registration.tsx) shows proof feedback, replacement uploads, checkout recovery, payment verification and invoice retries. [Review forms](../../apps/web-v2/src/reviews/review-form.tsx) distinguish private edits from sent versions, retry failed saves on reconnect and preserve comments for copying when edits are locked. Browser tests use simulated payments only.

**Ready when** an author can follow a paper from receipt through revision or acceptance without searching the page for the next task, and a reviewer can recover a draft without losing work. Check direct links, anonymisation and small screens.

### 12 · Organiser editors and administration · Implemented

| Surface                                                                                                                                                                          | Coverage                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Review form setup](../../apps/web-v2/src/settings/review-form.tsx) and [Tracks](../../apps/web-v2/src/settings/tracks.tsx)                                                      | **12A · Implemented.** Review setup shows ordered scales, inline errors, required answers and version impact. Track management explains author selection, renaming, removal and the last-track rule.                                   |
| [Email template editor](../../apps/web-v2/src/running/template-maker.tsx) and [Outreach](../../apps/web-v2/src/running/outreach.tsx)                                             | **12B · Implemented.** Template editing includes cursor-based variables, length checks, live previews and separate draft and organisation resets. Outreach covers CSV exceptions, recipient counts, confirmation and partial delivery. |
| [Integrations](../../apps/web-v2/src/settings/integrations.tsx) and [Audit log](../../apps/web-v2/src/settings/audit.tsx)                                                        | **12C · Implemented.** Search integrations, edit grouped permissions and manage one-time keys in a sheet. Filter loaded audit events, load older entries and expand long changes. Keep keys out of screenshots.                        |
| [Organisation](../../apps/web-v2/src/organisation/organisation.tsx), [account](../../apps/web-v2/src/account/profile.tsx) and [People](../../apps/web-v2/src/running/people.tsx) | **12D · Implemented.** Organisation switching protects edits and previews invoice details. Account shows required codes and active sessions. People distinguishes inherited access, conference roles and pending invitations.          |

**Ready when** each editor makes its save behaviour, consequences, error recovery and return path clear. Validate that Settings deep links retain their section and disabled modules remain inaccessible.

### 13 · Decisions, reporting and payment exceptions · Implemented

- [Decisions](../../apps/web-v2/src/running/decisions.tsx) distinguishes recording, releasing reviews and emailing authors. The record dialog lists up to 100 drafts at a time. Batch receipts identify unconfirmed requests and retry only eligible items. [Review evidence](../../apps/web-v2/src/running/evidence.tsx) separates author feedback from private committee notes.
- [Analytics](../../apps/web-v2/src/running/overview.tsx) offers per-tab CSV reports for all dates, searchable rankings and partial currency totals. Registration and financial exports follow the existing organiser permissions.
- [Registration](../../apps/web-v2/src/running/registrations.tsx) shows pending refund reservations, the remaining limit, conference-local dates, invoice retries and the reason sent to the author when student proof is refused. Test provider settlement separately before release.

### 14 · Shared states, accessibility and release review

- **14A · Implemented.** [Shared feedback](../../apps/web-v2/src/components/feedback.tsx) now includes queue and overview skeletons, illustrated empty results and distinct notices. [Read failures](../../apps/web-v2/src/components/load-failure.tsx) offer retry, sign-in with a return address or a route home. Confirmations restore focus and let the calling screen handle Escape. Full-page errors and missing routes share a campus illustration.
- **14B · Implemented.** Narrow tables show labelled records. The mobile drawer keeps keyboard focus inside and phone detail sheets open from the bottom. Browser checks cover 320, 390, 768 and 1024 px.
- **14C · Implemented.** Shared sheets expose modal semantics, validation and lists announce changes, and animated counts expose final values. Checks cover keyboard navigation, theme contrast, reduced motion and a 640 × 400 viewport equivalent to 200% zoom on 1280 × 800. Native zoom and screen-reader listening tests remain manual.
- **14D · Implemented.** The product tour, Privacy and Terms share navigation and a footer. The legal pages have dedicated illustrations, a responsive section index, stable anchors and links back to the tour.
- **14E · Local review complete.** All 69 Chromium scenarios passed on the production build. The [review](PHASE_14E_REVIEW.md) covers role journeys, mobile and desktop layouts, navigation fixes, public previews, recovery and performance.

## Inventory questions and scope

| Item                                                                 | Finding and recommended disposition                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [S-156](SCREEN_INVENTORY.md#documents-and-exports) analytics CSV     | Restored for Submissions, Reviews, Decisions and Registration. Exports use the full report for the selected tab and reporting currency.                                                                                                                                                 |
| [S-157](SCREEN_INVENTORY.md#documents-and-exports) manuscript format | The shared legacy template remains excluded from web-v2. A future template must be specific to its conference and managed by its organisers.                                                                                                                                            |
| Product Phase 5                                                      | Self-serve organisation onboarding, payment account connection, platform plans, administration and organisation data controls are future product work. The existing organisation selector and invoice fields cover only part of this scope.                                             |
| Intentional exclusions                                               | D15 defers bidding and conflict declaration. D16 excludes hosted public conference pages. The product landing page is separate. Legacy web, native mobile and provider-hosted checkout are outside this visual pass. Keep mobile compatibility and document outputs in cutover testing. |

## Route coverage and evidence

Reviewed the 32 page entries in [the app router](../../apps/web-v2/src/app), their shared layouts and the main nested workflows against the [legacy screen inventory](SCREEN_INVENTORY.md), [role map](INFORMATION_ARCHITECTURE.md), [decisions](DECISIONS.md) and [product plan](PLAN.md). The old inventory counts states, exports and mobile screens as well as pages. Its 157 rows cannot be subtracted from the new route count.

| Group                   | Pages | Addresses                                                                                                                       |
| ----------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------- |
| Public and personal     |     7 | `/` (guest landing or Home), `/welcome`, `/account`, `/organisation`, `/conferences/new`, `/privacy`, `/terms`                  |
| Account and joining     |     7 | `/account/{sign-in,create,forgot-password,reset-password}`, `/invitation`, `/invitation/decline`, `/submit/[token]`             |
| Conference management   |     9 | Under `/c/[conferenceId]` the overview, analytics, submissions, reviews, decisions, registration, people, messages and settings |
| Conference participants |     7 | Under the same prefix, updates, submit, papers, paper detail, submitted receipt, my-reviews and assignment detail               |
| Internal                |     2 | `/design` and `/health`                                                                                                         |

The [Phase 14E release review](PHASE_14E_REVIEW.md) supersedes the original browser spot checks. The public tour at `/welcome` and the guest landing page at `/` both passed against the local release environment. Deployment checks remain in [CUTOVER.md](CUTOVER.md).
