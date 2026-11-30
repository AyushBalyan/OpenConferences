# Information architecture

Who uses the product, what each role may do, and where every screen sits. This is one of the two documents Phase 3 has to agree; the other is `DESIGN_SYSTEM.md`.

Sections are added as each Phase 3 card is agreed:

1. Roles and permissions (this section, decision D22)
2. Navigation per role (card P3-1)
3. The paper page (card P3-12)
4. Missing screens (card P3-13)

The reviewer assignment workspace has its own document, [ASSIGNMENT_WORKSPACE.md](ASSIGNMENT_WORKSPACE.md).

## 1. Roles and permissions

Agreed with the owner on 2026-11-30 (decision D22, card P3-11). The table as approved is on the "Roles and navigation" page of the Redesign Directions canvas.

### The five roles

| Role               | In one line                                             |
| ------------------ | ------------------------------------------------------- |
| Author             | Submits papers and follows them through to registration |
| Reviewer           | Reviews the papers assigned to them                     |
| Chair              | Runs reviews and decisions                              |
| Organiser          | Runs the conference                                     |
| Organisation admin | Runs the organisation and everything in it              |

A platform admin role also exists for the people who run the product. It is not part of a conference and is covered in Phase 5.

### Who can do what

"Own" means only their own papers or reviews. "Assigned" means only papers assigned to them.

| What                                                        | Author        | Reviewer  | Chair        | Organiser       | Organisation admin  |
| ----------------------------------------------------------- | ------------- | --------- | ------------ | --------------- | ------------------- |
| **Papers**                                                  |               |           |              |                 |                     |
| Submit, revise and withdraw a paper                         | Own           | No        | No           | No              | No                  |
| See and download every paper                                | No            | Assigned  | Yes          | Yes             | Yes                 |
| Edit a draft or withdraw a paper for an author              | No            | No        | Yes          | Yes             | Yes                 |
| **Reviews and decisions**                                   |               |           |              |                 |                     |
| Write a review                                              | No            | Assigned  | No           | No              | No                  |
| Decline an assigned paper with a reason                     | No            | Yes (new) | No           | No              | No                  |
| Invite reviewers                                            | No            | No        | Yes (new)    | Yes             | Yes                 |
| Assign reviewers; remind, extend, replace, release          | No            | No        | Yes          | Yes             | Yes                 |
| Read every review, with reviewer names                      | Own, no names | Own       | Yes          | Yes             | Yes                 |
| Share reviews with authors                                  | No            | No        | Yes          | Yes             | Yes                 |
| Record and announce decisions                               | No            | No        | Yes          | Yes             | Yes                 |
| Message authors and reviewers; see the email log            | No            | No        | Yes (new)    | Yes             | Yes                 |
| Review progress figures                                     | No            | No        | Yes          | Yes             | Yes                 |
| **Money**                                                   |               |           |              |                 |                     |
| Register and pay; see own invoice                           | Own           | Own       | Own          | Own             | Own                 |
| See all registrations and invoices                          | No            | No        | No (was yes) | Yes             | Yes                 |
| Refund; extend a payment deadline; check student proof      | No            | No        | No (was yes) | Yes             | Yes                 |
| Revenue figures                                             | No            | No        | No (was yes) | Yes             | Yes                 |
| **Running the conference**                                  |               |           |              |                 |                     |
| Settings: dates, features, review form, fees, tracks, look  | No            | No        | No           | Yes             | Yes                 |
| Email templates and outreach campaigns                      | No            | No        | No           | Yes             | Yes                 |
| See the list of members                                     | No            | No        | Yes          | Yes             | Yes                 |
| Give and remove roles                                       | No            | No        | No           | Chair and below | Organiser and below |
| Integrations and API keys                                   | No            | No        | No (was yes) | Yes             | Yes                 |
| Audit log                                                   | No            | No        | No           | Yes             | Yes                 |
| **The organisation**                                        |               |           |              |                 |                     |
| Create a conference; organisation profile; payment accounts | No            | No        | No           | No              | Yes                 |

### Rules

- **Roles add up.** A person may hold several roles and gets everything any of them allows. An organisation-level role applies in every conference of that organisation.
- **An author is always an author of their own paper.** A chair or organiser who submits a paper sees its reviews as an author does, without reviewer names.
- **A second sign-in step** is required for chair, organiser and organisation admin on everything in their columns.
- **The menu follows the table.** Nobody is shown an item the server would refuse, and nobody is refused something their menu offers.
- **A module that is off is off for every role** (decision D18).

### What changes on the server

For Phase 4; none of it is made in Phase 3. Until then the server behaves as it does today.

| Change                                                                                     | Today                                                                                                                                                 |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| A chair may invite reviewers                                                               | Organiser and above only (`apps/api/src/review/invitations.service.ts`, `canManageConferenceReview`)                                                  |
| A chair may send messages to authors and reviewers and read the email log                  | Organiser and above only (`apps/api/src/messaging/messaging.controller.ts`)                                                                           |
| A chair may not see registrations, invoices, refunds, deadline extensions or student proof | Allowed (`apps/api/src/billing/billing.controller.ts`)                                                                                                |
| A chair sees review figures but not revenue                                                | One analytics endpoint returns both (`apps/api/src/analytics/analytics.controller.ts`)                                                                |
| A chair may not manage integrations or API keys                                            | Allowed, apart from invitation scopes (`apps/api/src/integrations/integration.controllers.ts`)                                                        |
| A reviewer may decline an assigned paper                                                   | No such action (see `ASSIGNMENT_WORKSPACE.md`)                                                                                                        |
| The second sign-in step covers every chair and organiser action                            | Skipped where a route asks only for membership: reading all reviews, analytics, editing or withdrawing a paper for an author, other people's invoices |
| An organisation admin sees reviewer names wherever an organiser does                       | Left out in one place (`apps/api/src/review/reviews.service.ts`)                                                                                      |

### Found while mapping, to check separately

- The home dashboard's organiser filter appears to pass only for platform admins (`apps/api/src/auth/me-dashboard.service.ts`). Not confirmed by running it. The same code is on `main`.
- The current web app hides paper downloads from chairs and organisers although the server allows them, and hides the members list from chairs although the server allows it.
