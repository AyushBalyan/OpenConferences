# The reviewer assignment workspace

The plan for one workspace that replaces the five screens where an organiser assigns reviewers and tracks and chases reviews today. Agreed with the owner on 2026-11-30 (decision D21, card P3-9). The server changes and the screen at `/c/<conference>/reviews` were built in Phase 4. The reminder that lists several papers in one email is offered only where the "Reminder digests" feature is on; elsewhere Remind beside each paper sends one email for that paper.

## Why

The owner named reviewer assignment as one of the major problems of the product (decision D15). A study of today's screens and API found:

- **Assigning is one reviewer to one paper at a time,** on a separate page. 285 of 330 assignments were made through the bot API instead.
- **The reviewer picker shows no real workload and no expertise.** Its "N assigned" hint counts one paper's cycle only, so it reads 0 or 1.
- **"Current assignments" lists one paper's cycle, not the conference.** Its cycle dropdown picks an arbitrary paper on load.
- **Remind, extend, release and replace each exist twice** with different wording. Release needs a reason on one screen and none on another.
- **There are two reminder mechanisms,** one email per assignment and one per reviewer, with separate daily limits.
- **"Overdue" has three definitions** and is counted as assignments in one place and as papers in another.
- **A reviewer cannot turn down a paper.** The statuses for it exist in the database but nothing sets them.
- **A released reviewer can never be put back** on the same paper in the same cycle.

## The screens

The agreed screens are on the "Assignment workspace" page of the Redesign Directions canvas, in the Colour blocks style: <https://claude.ai/artifact/GUGHJnbojVH9XxoziUwpud#page-assign>. The canvas is private to the owner. The Ink and line version follows the same layout.

| Screen             | What it is                                                |
| ------------------ | --------------------------------------------------------- |
| By paper           | The paper list, with one paper open in a side panel       |
| By reviewer        | The reviewer list, with one reviewer open in a side panel |
| Confirm the draft  | A modal opened from the draft bar                         |
| Release a reviewer | A modal that warns and asks for a reason                  |

## The design

### One page, two views

The workspace is one page called Reviews. A switch at the top changes between By paper and By reviewer. Both views show the same assignments.

- **Queue chips with counts** filter the list.
  - By paper: All, Needs reviewers, Overdue, Declined, Ready to decide.
  - By reviewer: All, Overdue, Has outstanding, Due in 3 days, All submitted, No papers.
- **Search** finds a paper by title or number, or a reviewer by name or research field. By paper also filters by track; By reviewer has a sort order.
- **Each row shows its reviews as squares:** review in, waiting, overdue, nobody yet, and in your draft. A legend sits under the list.

### Details open in a side panel

Clicking a row opens its details in a panel beside the list. The list stays visible, so the organiser can move straight to the next row. On a phone the panel becomes a full-screen sheet.

**A paper's panel shows:**

- its title, track and keywords, and how many reviewers it has of the number it needs;
- each reviewer with a status: Not started, Draft saved, Submitted, Overdue by N days, or Declined with the reason;
- the actions Remind, Extend deadline, Replace and Release on each unfinished review;
- "Add a reviewer": people who are not on the paper and are not its authors, best field match first. Each shows how many papers they have and how many are outstanding, and their research fields with the ones that match the paper's keywords marked.

**A reviewer's panel shows:**

- their research fields and four counts: assigned, submitted, outstanding and overdue;
- their outstanding papers, each with status and deadline and the actions Extend deadline, Replace and Release;
- Send reminder, which sends one email listing their outstanding papers, and Assign papers.

### Assigning goes through a draft

"Add to draft" collects an assignment without saving it. A bar at the bottom of the page says how many assignments are in the draft and that nothing is saved or emailed yet. The organiser can add reviewers to as many papers as they like, then confirm once.

### Modals are for warnings and final confirmations

Details never open in a modal. A modal appears only when the organiser is about to do something that is sent or cannot be quietly undone.

- **Confirm the draft.** Lists the draft by reviewer, with each reviewer's number of papers before and after. It warns about anything worth a look first, such as a reviewer who already has overdue reviews or a paper that would still be short. Each deadline can be changed and each row removed. The confirm button carries the count, for example "Assign 4 papers". Each reviewer gets one email listing their new papers, and the emails can be previewed first.
- **Release a reviewer.** Says what releasing will do to the paper and to the reviewer's work, asks for a reason, and offers Replace instead.
- **Replace a reviewer** uses the same pattern and also asks for a reason.

Extend deadline stays inline in the panel. Remind opens the existing reminder flow with its email preview, which is carried over as it is (decision D6).

### Reviewers can decline a paper

A reviewer can say they cannot review a paper and give a reason: a conflict, outside their field, or no time. The paper then shows in the Declined queue with the reason, and needs a reviewer again.

### Research fields

A reviewer's research fields are shown wherever a reviewer is picked. An organiser can enter them when inviting, and a reviewer can edit their own. Today they exist only for reviewers invited through bot batches.

## Rules

- **One wording for each action everywhere:** Remind, Extend deadline, Replace, Release. Release and Replace always ask for a reason.
- **One reminder flow.** A reminder for a single paper is the same flow with one paper ticked.
- **One meaning of overdue:** past its deadline, not submitted, and the cycle still open. It is counted as reviews, with the number of papers shown beside it.
- **"Cycle" everywhere.** The word "round" is not shown.
- **"Release" means taking a reviewer off a paper.** Showing reviews to authors is called "Share reviews with authors".

## What it replaces

| Today                                                                 | In the workspace                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| Paper review ledger, its filters and its action form (S-083 to S-086) | By paper view                                          |
| Reviewer overview and its filters (S-087, S-088, S-093)               | By reviewer view                                       |
| Current assignments and its Remove dialog (S-094 to S-096)            | Gone; By paper covers it                               |
| Manual assignment (S-101)                                             | "Add a reviewer" in a paper's panel, through the draft |
| Reviewer bids (S-097)                                                 | Not built; bidding is off (decision D15)               |
| Reminder flow with email preview (S-089 to S-092)                     | Carried over as it is, opened from either view         |
| Invitations (S-098 to S-100)                                          | Moves to People; not part of this workspace            |

Every action on today's screens has a place:

| Action today                           | Where it goes                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| Assign a reviewer                      | Add to draft, then Confirm the draft                                          |
| Copy reviewers from the previous cycle | An option under "Add a reviewer" when a paper is in its second or later cycle |
| Remind, per assignment or per reviewer | The one reminder flow                                                         |
| Extend deadline                        | Inline in either panel                                                        |
| Release, and the older Remove          | The Release modal, always with a reason                                       |
| Replace reviewer                       | The Replace modal, always with a reason                                       |
| Read reviews, Make decision            | A link from a paper's panel to Decisions                                      |
| Release reviews to authors             | "Share reviews with authors", from a paper's panel                            |

## Backend work this needs

Listed here for Phase 4. Each row says when it is done.

| Need                                                                               | Today                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Assign many in one request, with a result per row and safe retry                   | One at a time. The bot API's `requestId` pattern in `apps/api/src/integrations/bot-write.service.ts` is the model **Done: `POST /assignments/bulk`. A row that already exists comes back as already assigned, so sending again is safe.**                                                                                                                                           |
| Candidate reviewers for a paper: load, research fields, and why someone is blocked | Nothing. `aggregateReviewerWorkload` in `packages/schemas/src/reviewer-overview.ts` gives the load **Done: `GET /papers/:id/reviewer-candidates`.**                                                                                                                                                                                                                                 |
| A reviewer declines a paper with a reason                                          | `DECLINED` exists in `AssignmentStatus`, but only a paper's withdrawal sets it **Done.**                                                                                                                                                                                                                                                                                            |
| Research fields on the invitation form and on the reviewer's own profile           | Only on bot batch invitations (`ReviewerInvitation.researchFields`) **On the profile and in both lists: done. On the invitation form: with the People screen.**                                                                                                                                                                                                                     |
| Put a released reviewer back on a paper                                            | Blocked by the unique rule on cycle, paper and reviewer **Done: assigning them again makes their earlier row active.**                                                                                                                                                                                                                                                              |
| Filter, sort and page the lists on the server                                      | `GET /review-coordination` returns everything. The bot API's SQL in `apps/api/src/integrations/bot-read.service.ts` already filters **Done for the list by paper: queue, search, track and paging on `GET /review-coordination`. The rows are still worked out in memory, which is enough for hundreds of papers; moving the filter into SQL is left until a conference needs it.** |
| One shared overdue rule                                                            | Three. Move it to `packages/schemas/src/review.ts` beside `effectiveReviewDeadline` **Done: `isReviewOverdue` in `packages/schemas/src/review.ts`, used by the list by paper. The list by reviewer and the bot API's SQL keep their own code, which gives the same answer.**                                                                                                        |
| One assignment email per reviewer listing several papers                           | One email per assignment **Done for assignments made together.**                                                                                                                                                                                                                                                                                                                    |
| An email to a reviewer who is released                                             | None is sent **Done, also when they are replaced.**                                                                                                                                                                                                                                                                                                                                 |
| History for one paper's assignments                                                | Only the conference-wide audit log **Done: `GET /papers/:id/assignment-history`.**                                                                                                                                                                                                                                                                                                  |
| Export of assignments                                                              | None **Done: `GET /review-coordination/export`, a CSV file.**                                                                                                                                                                                                                                                                                                                       |

The bot API gains the same bulk assignment, so integrations and the screen share one path.

## Later options

Not in the first version; offered if an organiser asks:

- suggested assignments that balance load, which the organiser edits in the draft before confirming;
- a soft limit on papers per reviewer that warns in the draft;
- automatic chasing after a deadline has passed.
