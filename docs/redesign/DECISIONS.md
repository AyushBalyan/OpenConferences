# Decision log

Newest first. Each entry records what was decided, why, and what was rejected. A decision is changed by adding a new entry that replaces it, not by editing the old one.

## Board

The task board is a private page: <https://claude.ai/artifact/REW8XyPPQtyjuANUcM8yVY>

Columns are Backlog, Next, In progress (limit of three), Review and Done. Card keys such as `P2-3` mean phase 2, card 3.

---

## D32. Author and reviewer workspaces

Share the conference shell, searchable lists, status cards and inset details across roles. Author lists link to drafts and paper histories. Reviewers see deadlines and review progress without author details. Drafts include reviews with private changes awaiting resubmission.

Keep submission and review on continuous forms. Progress controls jump to each section so people can revisit earlier answers and review the paper without changing screens. Keep the manuscript, status and submission actions accessible on narrow screens. Score controls use the conference’s configured scale and native radio inputs. Separate comments for decision makers from comments for authors.

A failed author save blocks submission of the older draft. Offer a retry with the current text. Keep submission disabled during file uploads and author changes. Use the participant entry layout for reviewer invitations and the submission link, including sign-in and account creation from that link.

---

## D31. Messages, people and conference settings

Show a draft alongside a sample email. The sender can page through the chosen recipients. Filtering the checklist keeps selections outside the search results, and the confirmation still lists the audience before sending. Organisation templates may change the final wording.

Use the same searchable work lists and inset sheets for invitations, members, delivery history, campaigns, integrations and audit entries. Pending invitations remain visible in Members. Role controls follow the existing permissions.

Keep the settings sections addressable by URL. Separate the submission controls from the shareable link and group each phase’s dates together. Feature switches explain that changes save immediately once unlocked. The appearance preview uses sample figures and changes locally until saved.

---

## D30. Registration, checkout and finance

Keep the organiser’s registration list, student documents and Finance together. The summary counts cover the whole conference. Search, rate and payment filters narrow the list and the CSV export. A registration opens in the same sheet as a paper, with the fee, billing contact and payment history together. Preview the remaining payment balance before a refund.

Finance and Analytics share the same report, currency selector and warnings about missing conversions. Use only provider and reporting data for monetary figures. Registration management requires a conference management role and an enabled registration module.

Show authors their progress through billing, student proof when applicable, payment and registration. Keep checkout with the payment provider. Preview draft fee changes in Settings while keeping the existing edit lock and explicit save.

---

## D29. Conference overview and analytics

The overview pairs the current phase and action queues with an interactive submission history. Analytics uses the same chart and adds institution, reviewer, decision and registration breakdowns. Only people who run the conference can request financial figures, and only when registration is enabled.

Bars show new papers per period. The line tracks the running total across pages. Group by UTC creation date because that is what the review figures API supplies. Fill missing periods with zero and keep the two scales separate. Reveal bars in sequence, draw the curve and fade in its fill. Pointer, touch and keyboard selection all update the same detail panel. Respect reduced motion.

---

## D28. Reviews, assignment and decision workspaces

**Date:** 2026-12-21

Extend D27 to both directions of reviewer assignment and both stages of a decision. Use one summary card, search and filter system across Submissions, Reviews and Decisions. Keep the paper list in place behind a 560px inset sheet. On phones the rows stack and the queue filters scroll horizontally.

- Reviews shows the paper slots or the reviewer's completed workload. A proposed assignment contributes a separate draft indicator. The confirmed workload and totals stay unchanged until the server accepts the assignment. A conflict or a refused assignment keeps its explanation.
- Decisions separates draft outcomes, recorded decisions and email delivery. The delivery issues filter includes failed and bounced messages. It does not change who can be emailed. When the email log cannot be read, status stays unknown and sending remains unavailable.
- Review and decision summary cards count the whole corresponding queue. Text, track and outcome filters narrow the list within that queue. Queues can overlap, so their counts need not add up to the total.

## D27. Conference workspace and submission inspection

**Date:** 2026-12-21

Use the owner's Ferna recording as the reference for the first three surfaces. Keep the role and module rules in D22, screen caching in D26 and the floating detail model in D25. The visual guidance below supersedes earlier rules for these surfaces.

1. The conference frame uses a continuous canvas, Urbanist, a 248px rail and a sticky utility row. Navigation icons replace decorative squares. The page finder searches only available destinations. A local dark switch leaves the conference's saved appearance intact.
2. Submissions uses the four existing status groups as pastel summaries, with queue counts, search and a compact list. Counts reflect the current search and exclude drafts. The list shrinks for short results. The title and state stay visible on phones.
3. Paper inspection uses an inset 480px sheet. Keep actions visible while the body scrolls. Return to the same queue and position after closing. Full reading and editing stay on the paper page.

**Next review:** check these surfaces with chairs and organisers, including long titles and small screens. Then adapt Reviews and Decisions, followed by the overview and author and reviewer flows. Keep changes to the running product separate.

## D26. Screens remember what they loaded

**Date:** 2026-12-06

**Decision:** Asked for by the owner as part of making the app fast ("full caching in the new rebuild"). A screen keeps what it loaded for the life of the browser tab. Seen again within 30 seconds, it shows that and asks for nothing. Seen again later, it shows it at once and asks again in the background, redrawing only if the answer changed. After ten minutes it is forgotten.

Everything is forgotten when the person saves anything, signs in or out, or is found to be signed out.

Never remembered: who is signed in, the profile, registrations and payments, a single paper's page (its file check is polled), integration keys, and the choices inside a panel that depend on what was just changed.

**Why:** Every visit to a tab fetched everything again, so going back to a screen cost as much as opening it the first time.

**Rejected:** Remembering the answers of individual requests, as the old app does: it needs a list of which requests are safe, and a screen cannot tell an old answer from a new one. Adding a data-fetching library: the app's loads already go through one hook, which is all this needs.

**Consequence:** Something another person changes can take up to 30 seconds to appear on a screen that was already loaded, or a moment longer on one loaded earlier. A person's own change shows at once. A load is remembered only if it is given a name, and each name is used by one load; a test checks both.

## D25. Details open in a sheet over a dimmed page

**Date:** 2026-12-04

**Decision:** Decided by the owner after seeing a recording of the motion they like. The details of a row no longer open beside the list. They open in a sheet that slides in from the right edge over the page; the page behind is dimmed, and pressing the dimmed part closes the sheet. So do the close button and Escape.

This replaces the part of D21 and of the Phase 3 rules that said the list stays usable while details are open. Modals stay as they were: only for a warning or a final confirmation, and they may open from a sheet.

**Why:** The owner prefers one clear thing in front at a time, and the movement that goes with it.

**Rejected:** Keeping details beside the list on the Reviews screen only, which would give two behaviours for the same action.

**Consequence:** A list keeps its full width. To go from one row's details to another's, the sheet is closed first. In the assignment workspace the draft bar is under the dimmed page while a sheet is open, so a draft is confirmed after closing it.

## D24. A third visual style, and motion

**Date:** 2026-12-04

**Decision:** Asked for by the owner. This adds to D9 and replaces nothing in it.

- **A third style, Soft**, beside Colour blocks and Ink and line: large corners, cards lifted by a soft shadow, the open typeface Urbanist, and one green on a cool grey page. It has a light theme, Sage, and a dark one, Sage night.
- **Motion in every style.** Cards, panels, modals and messages arrive with a short rise; bars and columns grow to their value; hover and press ease. One easing curve and three lengths, as tokens.
- **Motion is decoration only.** It runs only when the person's device has not asked for less motion, and a test fails if a transition or animation is written outside that condition.

**Why:** The owner wanted the rounded, smooth feel of a dashboard they like. A style is the unit that carries font, corners and depth, so it is added as a style and no existing conference changes its look (D17).

**Rejected:** Reshaping Colour blocks to this look, which would change every conference already on it. Copying the other product's code, drawings or name; only the general feel is followed.

**Consequence:** A style may now set a card shadow. Existing conferences gain motion and nothing else. Details are in `DESIGN_SYSTEM.md` under "Soft, the third style" and "Motion".

## D23. How Phase 4 is carried out

**Date:** 2026-11-30

**Decision:** Decided by the owner with the Phase 4 plan.

- **Order.** The new app is built one role at a time: account, author, reviewer, chair, organiser. A foundation step comes first: the app frame, an invented demo conference, and the look as a conference setting.
- **Sign-off.** Screens drawn in Phase 3 are built as approved. The others are built from the design system and the agreed rules, and the owner reviews each role in the running app when it is finished.
- **Server work.** Each role's server changes are built just before its screens, in their own pull requests with tests.
- **Merging.** Claude merges each pull request into `redesign` once both CI jobs, "Lint, typecheck and test" and "Browser tests for web-v2", have passed, and reports what landed. Nothing goes to `main`.
- **The menu shows only screens that exist.** Each menu item is switched on in the pull request that adds its screen.

**Why:** Reviewing the real app is faster than drawing every remaining screen first, and the rules those screens follow are already agreed. Building a role's server changes with its screens means each role ends complete and usable.

**Rejected:** Drawing every remaining screen on the canvas before building it. Building all server changes before any screen. The owner merging every pull request.

**Consequence:** About 33 pull requests. A role's card moves to Done when the owner says the role is right, not when its pull requests merge.

## D22. What each role may do, and the shell of the new app

**Date:** 2026-11-30

**Decision:** Decided by the owner with the Phase 3 plan (card P3-11).

- **Roles.** There are five roles in a conference: author, reviewer, chair, organiser and organisation admin. A chair runs reviews and decisions only. The full table is in [INFORMATION_ARCHITECTURE.md](INFORMATION_ARCHITECTURE.md).
- **A chair gains** inviting reviewers, and sending messages to authors and reviewers with the email log.
- **A chair loses** registrations, invoices, refunds, payment deadline extensions, student proof checks, revenue figures, and integrations and API keys.
- **The menu follows the table.** Nobody is shown an item the server would refuse.
- **Structure.** Direction A, the lifecycle workspace, is the shell of the new app: a sidebar per conference and an overview built around the conference's phases. Dense lists such as Submissions and Reviews work like direction B: one searchable list with queue chips and a side panel.
- **Illustrations** are drawn as simple SVG, once per visual style, and recoloured by each theme. This closes the question left open in D9.

**Why:**

- **Chair.** Nobody holds the role in production, so it can be given a clear meaning now. A chair who assigns reviewers needs to be able to invite them. Refunds and revenue belong to whoever runs the conference's money, and a chair could already create an API key that reads registrations.
- **Structure.** The Colour blocks and Ink and line screens the owner approved already use a sidebar per conference, and the assignment workspace (D21) is direction B's list with a side panel.
- **Illustrations.** Drawn shapes need no licence and can follow both styles and every theme.

**Rejected:**

- Keeping today's chair permissions and only fixing the menu. Leaving the chair role out of the first version.
- Direction A without queue chips, and direction B throughout.
- An open-licence illustration set, and commissioned illustrations.

**Consequence:** The server changes are listed in `INFORMATION_ARCHITECTURE.md` and made in Phase 4; until then the server behaves as today. The second sign-in step is extended to every chair and organiser action, where today some routes skip it.

## D21. One reviewer assignment workspace

**Date:** 2026-11-30

**Decision:** Decided by the owner (card P3-9). Assigning reviewers and tracking and chasing reviews happen on one page with two views, By paper and By reviewer, replacing five screens. The full plan is in [ASSIGNMENT_WORKSPACE.md](ASSIGNMENT_WORKSPACE.md), and the agreed screens are on the "Assignment workspace" page of the Redesign Directions canvas.

- **Details open in a side panel** beside the list. Modals are used only for warnings and final confirmations: confirming the draft, releasing a reviewer and replacing one.
- **Assigning goes through a draft.** Picks are collected, nothing is saved or emailed, and one confirmation creates them all.
- **The reviewer picker shows load and research fields,** with the fields that match the paper's keywords marked.
- **A reviewer can decline a paper** with a reason.

**Why:**

- **One page.** The five screens show the same assignments, and remind, extend, release and replace each exist twice with different wording.
- **Side panel.** The owner compared both versions as screens. The list stays visible beside the details, so the organiser can move from paper to paper while assigning.
- **Draft.** 285 of 330 assignments were made through the bot API, because the screen assigns one reviewer to one paper at a time.
- **Load and fields.** Today's picker shows neither, so the organiser chooses blind.
- **Declining.** A reviewer who cannot review a paper can only ignore it or write to the organiser.

**Rejected:**

- The audit's proposal to merge two of the five screens and cut one.
- Details in a modal.
- A paper list only, with reviewers seen only in the panel, and three tabs for Assign, Track and Chase.
- Saving each assignment immediately.
- Suggested assignments that balance load, in the first version. They stay a later option.

**Consequence:** Built in Phase 4. The plan lists the backend work it needs, none of which exists today: assigning many in one request, a query for candidate reviewers, a reviewer declining a paper, research fields on invitations and profiles, and putting a released reviewer back on a paper. Reviewer invitations move to People. Reviewer bids are not built (decision D15).

## D20. How reviewer invitations work

**Date:** 2026-11-29

**Decision:** Decided by the owner after discussion (card P3-10). This settles item 10 of the customisation audit and item 4 of the screen inventory.

- **Accepting.** One click on the button in an emailed invitation signs the person in and accepts it, as today. The two acceptance routes and their three helper pages (S-017 to S-021) become one page. That page also shows why a link failed: expired, used, removed or meant for another address.
- **Signing in.** Signing in from an invitation link accepts that invitation and any other pending invitation from the same organisation. Invitations from other organisations are no longer accepted. Someone who signs in without a link sees their pending invitations on their home screen, each with Accept and Decline. Nothing is accepted for them.
- **Sign-in links.** Only an invitation sent by email carries a sign-in link. Links from a batch or the bot API are sent by organisers through their own channels and may be forwarded. They still ask the person to sign in or sign up with the invited address.
- **Expiry.** The invitation, its sign-in link and invitations made through the bot API all last for the conference's invitation lifetime (default 7 days, 1 to 30). The fixed 7 days goes from the three places that still use it (C-164, C-217, C-245).
- **First visit.** The acceptance page asks a new reviewer for their name, which review emails use to greet them. A password is optional there and can be set at any time from account settings.
- **Wording.** The invitation email greets the reviewer as "Dear {name}," or "Hello," when no name is known, in place of "Dear Professor,". The warning that the dashboard may look empty goes. The sender name comes from the organisation profile.
- **Unchanged.** Declining needs no account. An invitation can be accepted only by an account with exactly the invited address. Only organisers and organisation administrators may invite; whether chairs may is part of card P3-11.

**Why:**

- **One click.** It is how 200 reviewers have joined so far, and the button already says "Accept invitation". A second confirmation adds a step without protecting anyone.
- **Sign-in acceptance.** Accepting invitations from every organisation on sign-in let signing in through one organisation accept another organisation's invitations. Limiting it to the organisation whose link was followed keeps the one-click experience without that.
- **Batch links.** They are shared by hand and forwarded, so a batch link that signed the person in would give whoever holds it the reviewer's account.
- **One expiry.** It stops a sign-in link expiring before the invitation it belongs to.

**Rejected:**

- An invitation page with Accept and Decline before anything is accepted.
- Listing every pending invitation to answer on sign-in, even when a link was followed.
- Keeping sign-in accepting across all organisations.
- Sign-in links in batch and bot links, and no sign-in links at all.
- Requiring a password on the first visit, and keeping the name skippable.

**Consequence:**

- This is built in Phase 4 with the reviewer screens.
- The API keeps `acceptPendingInvitations` for the current web app until cutover. The new app calls a version limited to one organisation.
- The reviewer invitation template is rewritten as the next platform template version. Organisations that already hold their own copy keep it, as in Phase 2.

## D19. Phase rows follow the old date columns until cutover

**Date:** 2026-11-29

**Decision:** A conference's dates are now rows in `conference_phases`: one row per phase, with when it opens and when it closes. Until cutover the older date columns and the two dates inside the fee schedule stay the place that is written. The database rebuilds a conference's phase rows whenever that conference changes, in one direction only. New code reads the rows. The new `PUT /conferences/:id/phases` writes the older places, and writes the registration deadline to both of them.

**Why:** The Phase 2 plan chose to keep the rows and the old columns in step both ways. One direction does the same job with less that can go wrong: there is one place that is written, so the two can never disagree, and code and tests merged from `main` keep working without change. Two-way triggers would need a rule for which side wins and a guard against the triggers calling each other.

**Rejected:** Two-way sync, for the reason above. Routing every writer through new code now, which the weekly merges from `main` would keep breaking.

**Consequence:** A phase that belongs to a module has a row only while the module is on; the date itself stays in the old column, so switching the module back on brings the phase back. Phases other than submission and bidding have only a closing date until cutover, because the old columns have nowhere to keep an opening date. Where the registration deadline was stored twice with different values, the row holds the fee schedule's value, which is the one billing has always used. The trigger, the old columns and the two fee schedule dates go at cutover (`CUTOVER.md`).

## D18. A module that is off is off for organisers too

**Date:** 2026-11-29

**Decision:** When a module is off, every route that belongs to it is refused for everyone, with the code `MODULE_OFF`. There is no organiser-only view of a feature the conference does not use. Existing conferences keep reviewer bidding and conflict declaration off.

**Why:** Decision D14 says a module that is off is gone for everyone. Until now, bidding and conflict declaration were "off" in a narrower sense: reviewers were refused, but organisers could still open the oversight screens and declare a conflict themselves. Keeping that would mean a third state for two modules.

**Rejected:** Giving existing conferences the two modules switched on, which would let reviewers bid and declare conflicts where they cannot today. A special "organisers only" state.

**Consequence:** This is the one place where an existing conference does not behave exactly as before (D17): on `redesign`, the organiser's bidding oversight and conflict screens in the current web app answer "switched off". Production holds one bid and no conflict declaration, and the audit already marks those screens as not carried over (D15). Declared conflicts are ignored when assigning reviewers while the module is off; being an author of the paper always blocks an assignment.

## D17. How Phase 2 is carried out

**Date:** 2026-11-29

**Decision:** The owner approved the Phase 2 plan, which takes these decisions.

- **Merging.** Each Phase 2 pull request into `redesign` is merged once its checks pass, without waiting for the owner, who is told what landed. This covers Phase 2 pull requests into `redesign` only.
- **The current web app keeps working on `redesign` until Phase 4.** The API only grows. Old fields stay and are derived from the new data in one file, which is deleted with `apps/web`.
- **Existing conferences are migrated to exactly what they do today.** A new conference gets the new defaults (D14).
- **Migrated review forms require all three scores.** Existing reviews without scores are left as they are and never re-checked.
- **Withdrawal for non-payment is off for every existing conference.** That is what happens today: the job that would do it has no schedule and is never called.
- **Payment keys stay in the server environment for now.** Phase 2 builds the provider-neutral layer and a payment account per organisation. Encrypted storage of each organisation's keys comes in Phase 5, with the screen where an organisation connects its account.
- **Existing conferences keep today's email wording as their own copy.** The platform defaults become neutral.
- **Not touched:** how a reviewer invitation is accepted, which is card P3-10.

**Why:** CI typechecks the current web app and its tests exercise the backend, so breaking it would remove the main safety net. Migrating to today's behaviour keeps ground rule 2.2: production data has to pass through every migration unchanged in effect.

**Rejected:** Waiting for the owner on every pull request. Changing API responses in place. Resetting existing conferences to the new defaults. Storing payment keys before there is a screen to enter them.

**Consequence:**

- Phase 2 is about 24 pull requests, each its own card. Nothing is dropped from the database in this phase; every removal is listed for cutover.
- One exception to ground rule 3.2: the migration that turns today's single-country price conversion into the general "local price for one country" setting, and the file that keeps the old field working, each name that country and currency once. Both are removed by Phase 6.
- Copying today's wording to existing conferences carries one conference's name into the copies of the others until someone edits them.

## D16. No public conference page in this version

**Date:** 2026-11-29

**Decision:** The product does not build a public page for each conference. A conference keeps its own independent website, and the product links to it.

**Why:** Decided by the owner. The conferences run on the product already have their own sites, so a second public page would duplicate them.

**Rejected:** The public conference page planned for Phase 5 (call for papers, dates, tracks, fees and a submit button).

**Consequence:** The item is removed from Phase 5 of the plan and from its exit criteria, and card P5-5 is removed from the board. The conference profile gains one setting, the address of the conference's own website, shown in emails and on the page an author lands on from the submit link. That landing page still has to name the conference, which it does not do today.

## D15. The Phase 1 audit proposals are accepted, with three held back

**Date:** 2026-11-29

**Decision:** The owner accepts the proposals in the three audits as written: all five in `SETTINGS_AUDIT.md`, eleven of the twelve in `CUSTOMISATION_AUDIT.md`, and five of the eight in `SCREEN_INVENTORY.md`. Three are held back:

- **Reviewer assignment.** The owner names the spread of assignment work over five screens as one of the major problems of the product. The audit's proposal (merge two screens, cut one) is not adopted as the answer. A plan comes first (card P3-9).
- **Reviewer invitations.** How a reviewer is invited, accepts and signs in is to be discussed as a whole. This holds two proposals: one acceptance flow, and no longer accepting every pending invitation on sign-in (card P3-10).
- **The public conference page.** See D16.

**Why:** The owner's words: "rest proceed with proposed suggestions".

**Rejected:** Nothing else was changed.

**Consequence:** The verdicts in the three audits stand as the input to Phase 2 and Phase 3. The main ones: one registration deadline, kept as a phase date; reviews checked on the server against the review form; sender identity on the organisation with a contact address per conference; a time zone on the organisation that a conference can override; a payment account per organisation; a general "local price for one country" rule, off by default; two fee audiences and two periods in the first version; registration as a module; neutral email templates with a copy per conference; platform settings for the product name and support address; the chair's permissions settled in Phase 3; self-service organisation sign-up in Phase 5. The bidding and conflict screens are not built in the first version of `apps/web-v2`.

## D14. Ten building blocks and eleven modules

**Date:** 2026-11-29

**Decision:** Every conference has ten fixed building blocks: organisation, person and role, conference, phase, submission, review form, review, decision, email and track. Eleven features are modules with a switch per conference: reviewer bidding, conflict declaration, author response, revisions, final versions, registration and payment, student rate, multiple tracks, outreach campaigns, integrations and reminder digests. A new conference starts with revisions and final versions on and the rest off. The full list, with what each switch removes, is in [BUILDING_BLOCKS.md](BUILDING_BLOCKS.md).

**Why:** Agreed by the owner from the Phase 1 audits. Person and role, review, decision and email are in every flow but were missing from the list. Fee and registration cannot be fixed blocks, because a conference that charges nothing must still be able to accept papers.

**Rejected:** The eight blocks in the earlier ground rule 3.1, which listed fee and registration as fixed.

**Consequence:** Ground rules 3.1 and 3.4 are updated. Existing conferences are migrated to exactly what they do today. A module that is off must pass five tests: the menu does not show it, settings do not ask for it, the server refuses it in one place, nothing depends on it silently, and its emails and jobs stop.

## D13. Vercel does not build previews for redesign branches

**Date:** 2026-11-28

**Decision:** `apps/web/vercel.json` on `redesign` tells Vercel to skip the build when the branch is `redesign` or starts with `rd/`. Every other branch, including `main`, builds as before.

**Why:** Vercel builds a preview of the current web app for every pushed branch. The first pushes of `redesign` produced seven. They show nothing new, because the new frontend is `apps/web-v2`, which Vercel does not build. A preview may also be publicly reachable and may be pointed at the live API, which ground rule 1 is there to prevent. Chosen by the owner.

**Rejected:** Leaving the previews. A rule that skips every build from this file, which would also stop production builds after cutover and would have to be remembered and removed.

**Consequence:** The rule names the branches, so it is harmless on `main` after cutover and needs no removal step. A branch cut before this change still builds a preview until it includes it. When `apps/web-v2` needs previews, it gets its own Vercel project.

## D12. Card branches are named `rd/<short-name>`

**Date:** 2026-11-28

**Decision:** Each card's branch is cut from `redesign` and named `rd/<short-name>`, for example `rd/p1-settings-audit`.

**Why:** Ground rule 5.3 asked for `redesign/<short-name>`. Git cannot hold a branch called `redesign/…` next to a branch called `redesign`, so the first card branch could not be created.

**Rejected:** Renaming the long-running branch, which is already written into the plan, the guard and the CI workflow.

**Consequence:** Ground rule 5.3 is updated.

## D11. Audit documents may quote real names, and may use a backup once

**Date:** 2026-11-28

**Decision:** Three rules for the Phase 1 audit, approved by the owner with the Phase 1 plan.

- The audit documents quote hard-coded conference and organiser names as evidence, with the file and line. This is an exception to ground rule 5.5.
- Real values come from a production backup file restored into a separate local database, `audit_snapshot`. Nothing connects to production. Tables that hold credentials are restored empty. The database is dropped when Phase 1 ends.
- From that copy, a document may contain setting values (fees, dates, keys) and counts. It may not contain participant names, email addresses, paper titles or payment records.

**Why:** An audit that cannot name what it found is not usable, and Phase 2 migrations have to be written against what production really holds. The repository is public, so what may be written down needs a firm line.

**Rejected:** A read-only query against production, which the owner declined in favour of a backup. Auditing from code and test data only, which would leave real values unknown.

**Consequence:** Ground rules 1.5 and 5.5 are updated. `infra/redesign/audit/snapshot.sh` restores and drops the copy; query results are written to a folder git ignores.

## D10. The local-database guard has no off switch and is removed at cutover

**Date:** 2026-11-28

**Decision:** On `redesign`, the API, the worker, the database client and every Prisma command refuse a `DATABASE_URL` that is not on `localhost`, `127.0.0.1` or `::1`. No environment variable turns the check off. The redesign runs on its own local Postgres server on port 55433, started by `infra/redesign/db.sh`, and reads `.env.redesign`, which is committed because it holds no secret.

**Why:** Ground rule 1.4 says redesign code never connects to production. A check that a variable can disable is one copied line away from being disabled. A server of its own keeps redesign migrations away from every other local database, and needs no Docker.

**Rejected:** A switch such as `ALLOW_REMOTE_DATABASE=true`. A check that only runs in development. Sharing the Postgres server of the main checkout. An ignored environment file copied from an example, which a fresh clone would have to create by hand.

**Consequence:**

- Production cannot start from this code as it is. The cutover has to remove the guard in the same change that merges `redesign` into `main`: the check in `packages/config`, the one in `packages/db`, `packages/db/prisma.config.ts`, and the scripts in `packages/db/package.json` that name `.env.redesign`. This is now a step in Phase 6 of the plan.
- A hosted staging database (D3) needs a decision that replaces this one before it can be used.
- The guard cannot see a tunnel that makes a remote database appear on `localhost`.

This entry was written during the Phase 0 work and confirmed by the owner on 2026-11-28.

## D9. Two visual styles, switchable per conference, with themes and a brand colour

**Date:** 2026-11-28

**Decision:** `apps/web-v2` ships two visual styles, Colour blocks and Ink and line. An organiser picks the style, one of its preset themes and optionally a brand colour in Settings, Appearance. Themes are Classic, Lighter, Pastel and Dark for Colour blocks, and Paper and Slate for Ink and line. A new conference starts on Colour blocks, Classic until the owner says otherwise.

**Why:** The owner could not choose between the palettes and asked for themes with an option to set your own. They approved the working switcher ("it works and i like this approach") and, after one rework, the Ink and line style ("Ink looks right"). This entry is recorded from those replies; the owner approved the look and the approach and did not separately say "ship both".

**Rejected:** One fixed style and palette. A full colour editor, because a free choice of every colour cannot be kept readable.

**Consequence:**

- Components never name a colour. They use named roles (background, surface, text, line, accent, attention and the section colours), and a theme is one set of values for those roles.
- A brand colour is adjusted automatically until text on it reaches a contrast of 4.5 to 1, and the organiser is told when that happens.
- Colours that carry meaning, such as error and success, do not change with the brand colour.
- Three parts exist once per style: the overview header, the section card and the illustrations. Everything else is one layout restyled by the roles.
- Every illustration is needed in a filled form and an outline form.
- Emails and PDFs cannot read the roles at display time, so they are given the resolved colours when they are generated.
- Both styles are covered by the browser tests.

The mockup is the "Style and theme switcher" artboard on the design canvas.

## D8. Visual design comes first, and it has to feel alive

**Date:** 2026-11-27

**Decision:** Settle the visual style of `apps/web-v2` before other redesign work. The style uses illustrations where they help: overview cards, empty states, first-run and confirmation moments.

**Why:** The owner's judgement is that the product is about 80% complete in function. What it lacks is taste: screens read as plain white boxes. The reference for the feel is Ex Ordo's dashboard cards, which pair one large figure with a line illustration.

**Rejected:** The greys-only style used in the structure mockups, which was chosen to compare navigation and was never meant as the final look.

**Consequence:** The visual half of Phase 3 runs ahead of Phases 1 and 2. Illustrations become part of the design system and need one consistent source.

## D7. Every conference can be customised without code

**Date:** 2026-11-27

**Decision:** Features are switched on or off per conference, each feature has typed settings with defaults, and the review form is built by the organiser.

**Why:** Reviewer bidding and conflict declaration had to be switched off in code for every conference, because there was no way to switch them off for one. The review form's criteria are stored per conference but no screen edits them and the review screen ignores them.

**Rejected:** Code constants and per-deployment flags.

**Consequence:** Phase 2 gains a settings registry, a feature switch per conference and a versioned review form builder. Existing conferences are migrated to exactly today's behaviour.

## D6. The second app stands, and proven screens are carried over

**Date:** 2026-11-27

**Decision:** D4 stands: the new frontend is `apps/web-v2`. Screens that already work well are carried into it and restyled, not redesigned from nothing: the decisions workspace, the registrations list, the reminder flow with its email preview, and the review form with autosave.

**Why:** Chosen by the owner. A check of all 65 current screens found these to be ahead of the mockups.

**Rejected:** Improving `apps/web` in place, which was proposed on 2026-11-27 and declined.

**Consequence:** Ground rule 4.5 changes from "no screen is ported as it is" to "a screen is carried over only when the screen check marks it as proven".

## D5. The task board is a private page, not GitHub Projects

**Date:** 2026-11-26

**Decision:** Track redesign work on a private board page.

**Why:** Chosen by the owner over the alternatives below. It also keeps the roadmap out of the public repository.

**Rejected:** GitHub Projects (linked to pull requests, but visible on a public repository); a markdown board in the repository (no drag and drop).

**Consequence:** Cards are not linked to pull requests automatically. Each pull request names its card key in the title.

## D4. The new frontend is a second app, not a restyle

**Date:** 2026-11-26

**Decision:** Build `apps/web-v2` beside `apps/web` in the same monorepo, against the same API contracts.

**Why:** The clutter comes from the navigation and screen structure, which mirror the database. Restyling pages inside the same structure would not remove it.

**Rejected:** Redesigning `apps/web` page by page; a separate frontend repository.

**Consequence:** Two frontends exist until cutover. `apps/web` receives production fixes only.

## D3. The redesign has its own database

**Date:** 2026-11-26

**Decision:** The redesign uses a local Postgres database, `openconferences_redesign`, with invented seed data.

**Why:** Redesign migrations would break the code serving the running conferences if they ran against production.

**Rejected:** Sharing the production database with backward-compatible migrations only, which would slow every schema change and put live reviews and payments at risk.

**Consequence:** The schemas drift on purpose and are brought together once, at cutover, after a rehearsal on a production copy. A hosted staging database is added when someone other than the developer needs to try the redesign.

## D2. `main` stays the live product

**Date:** 2026-11-26

**Decision:** `main` keeps serving the running conferences. The redesign lives on a long-running `redesign` branch that never deploys to production.

**Why:** CI, image builds, the production migration, Coolify and Vercel are all triggered by `main`. Leaving them alone means nothing on the server changes while conferences are in progress.

**Rejected:** Moving the live product to a release branch and making `main` the redesign, which would mean editing four workflows, the Vercel production branch and the image tags Coolify tracks.

**Consequence:** `redesign` must not be merged into `main` before cutover. Fixes on `main` are merged into `redesign` regularly.

## D1. Redesign in place, not in a forked repository

**Date:** 2026-11-26

**Decision:** Keep one repository and one backend. Change the backend where the audit says to, and replace the frontend.

**Why:** The organisation-scoped schema, row-level security, typed contracts, worker jobs and payment reconciliation are sound and expensive to rebuild. The problems are organiser-specific behaviour and the interface.

**Rejected:** A fork or a rewrite in a new repository, which would mean applying every fix twice and migrating existing conferences across repositories later.

**Consequence:** Every redesign migration has to work on existing production data.
