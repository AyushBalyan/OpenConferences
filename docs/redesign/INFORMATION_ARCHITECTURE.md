# Information architecture

Who uses the product, what each role may do, and where every screen sits. This is one of the two documents Phase 3 has to agree; the other is `DESIGN_SYSTEM.md`.

Sections are added as each Phase 3 card is agreed:

1. Roles and permissions (this section, decision D22)
2. Navigation per role (section 2, card P3-1)
3. The paper page (section 3, card P3-12)
4. Missing screens (section 4, card P3-13)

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

For Phase 4; none of it was made in Phase 3. Each row says when it is done.

| Change                                                                                     | Today                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A chair may invite reviewers                                                               | Organiser and above only (`apps/api/src/review/invitations.service.ts`, `canManageConferenceReview`) **Done in Phase 4.**                                                                      |
| A chair may send messages to authors and reviewers and read the email log                  | Organiser and above only (`apps/api/src/messaging/messaging.controller.ts`) **Done in Phase 4: the email log, and `POST /conferences/:id/messages` with `GET .../messages/recipients`.**       |
| A chair may not see registrations, invoices, refunds, deadline extensions or student proof | Allowed (`apps/api/src/billing/billing.controller.ts`) **Done in Phase 4.**                                                                                                                    |
| A chair sees review figures but not revenue                                                | One analytics endpoint returns both (`apps/api/src/analytics/analytics.controller.ts`) **Done in Phase 4: `GET /analytics/reviews` for a chair; the overview with revenue is for organisers.** |
| A chair may not manage integrations or API keys                                            | Allowed, apart from invitation scopes (`apps/api/src/integrations/integration.controllers.ts`) **Done in Phase 4.**                                                                            |
| A reviewer may decline an assigned paper                                                   | No such action (see `ASSIGNMENT_WORKSPACE.md`) **Done in Phase 4.**                                                                                                                            |
| The second sign-in step covers every chair and organiser action                            | Skipped where a route asks only for membership: reading all reviews, analytics, editing or withdrawing a paper for an author, other people's invoices **Done in Phase 4.**                     |
| An organisation admin sees reviewer names wherever an organiser does                       | Left out in one place (`apps/api/src/review/reviews.service.ts`) **Done in Phase 4.**                                                                                                          |

### Found while mapping, to check separately

- The home dashboard's organiser filter appears to pass only for platform admins (`apps/api/src/auth/me-dashboard.service.ts`). Not confirmed by running it. The same code is on `main`.
- The current web app hides paper downloads from chairs and organisers although the server allows them, and hides the members list from chairs although the server allows it.

## 2. Navigation per role

Agreed with the owner on 2026-11-30 (card P3-1). The boards as approved are on the "Roles and navigation" page of the Redesign Directions canvas. The shell is direction A, the lifecycle workspace, with direction B's lists (decision D22).

### The shell

- **Home** comes before any conference: one card per conference, with what is waiting for the person there. Pending reviewer invitations appear here (decision D20). Someone with one conference and one role skips Home and lands inside the conference.
- **One sidebar per conference.** Its items depend on the person's roles and on which modules the conference has switched on.
- **Top bar, for everyone:** the conference switcher, Updates as a bell, and the account menu with Profile and security and Sign out.
- **Several roles in one conference:** someone who runs the conference and also has papers or reviews gets a "My work" group at the top of the sidebar, with My papers and My reviews.
- **Analytics is not a menu item.** Review figures sit on Overview and Reviews; revenue sits on Overview and Registration.

### The sidebar

| Item           | Under it                                                                                   | Author | Reviewer | Chair                  | Organiser and organisation admin        |
| -------------- | ------------------------------------------------------------------------------------------ | ------ | -------- | ---------------------- | --------------------------------------- |
| My papers      | Each paper opens its paper page                                                            | Yes    |          |                        |                                         |
| Submit a paper |                                                                                            | Yes    |          |                        |                                         |
| My reviews     | Each opens the review form                                                                 |        | Yes      |                        |                                         |
| Overview       | Phases, what needs attention, figures                                                      |        |          | Yes                    | Yes, with revenue                       |
| Submissions    |                                                                                            |        |          | Yes                    | Yes                                     |
| Reviews        | The assignment workspace                                                                   |        |          | Yes                    | Yes                                     |
| Decisions      |                                                                                            |        |          | Yes                    | Yes                                     |
| Registration   | All registrations; Student proof                                                           |        |          |                        | If the module is on                     |
| Messages       | Send a message; Email log                                                                  |        |          | Yes                    | Yes, with Templates, and Outreach if on |
| People         | Reviewers and invitations; Members                                                         |        |          | Yes, members view only | Yes, with roles                         |
| Settings       | Dates and phases; Features; Review form; Fees; Tracks; Appearance; Integrations; Audit log |        |          |                        | Yes                                     |

An author lands on My papers, a reviewer on My reviews, and everyone else on Overview. An organisation admin has the organiser's sidebar in every conference, and on Home also has Create a conference and Organisation (profile, payment accounts, admins).

Registering and paying stay on the author's paper page; an author has no Registration item.

### Every screen

"New" does not exist today. "Kept" is carried over and restyled (decision D6). The codes are from `SCREEN_INVENTORY.md`.

| Screen                            | Who sees it                               | Replaces today                                                               |
| --------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- |
| **Before signing in**             |                                           |                                                                              |
| Sign in                           | Everyone                                  | S-002, S-007                                                                 |
| Create an account                 | Everyone                                  | S-003, S-004                                                                 |
| Reset password                    | Everyone                                  | S-005, S-006                                                                 |
| Submit to a conference            | Anyone with a submit link                 | S-016. Names the conference and links to its website (D16)                   |
| Reviewer invitation               | Anyone with an invitation                 | S-017 to S-021 (D20)                                                         |
| Decline an invitation             | Anyone with an invitation                 | S-022                                                                        |
| Privacy; Terms (kept)             | Everyone                                  | S-012, S-013                                                                 |
| **Home and account**              |                                           |                                                                              |
| Home                              | Everyone signed in                        | S-027                                                                        |
| Updates                           | Everyone signed in                        | S-030, opened from the bell                                                  |
| Profile and security (new)        | Everyone signed in                        | S-008. Adds name, password, research fields, and switching sign-in codes off |
| Create a conference               | Organisation admin                        | S-028                                                                        |
| Organisation (new)                | Organisation admin                        | Nothing. Profile, payment accounts and admins                                |
| **Author**                        |                                           |                                                                              |
| My papers                         | Author                                    | S-036, the author's view                                                     |
| Submit a paper                    | Author                                    | S-040                                                                        |
| Paper page                        | Author; chair and above                   | S-044. Sections appear only when they apply                                  |
| **Reviewer**                      |                                           |                                                                              |
| My reviews                        | Reviewer                                  | S-054. Adds declining a paper (D21)                                          |
| Review form (kept)                | Reviewer                                  | S-055                                                                        |
| **Running reviews and decisions** |                                           |                                                                              |
| Overview                          | Chair and above                           | S-060, S-070                                                                 |
| Submissions                       | Chair and above                           | S-036, the organiser's view                                                  |
| Reviews                           | Chair and above                           | S-083, S-087, S-095, S-101 (D21)                                             |
| Decisions (kept)                  | Chair and above                           | S-103, S-110                                                                 |
| Send a message (new)              | Chair and above                           | Nothing. A message to chosen authors or reviewers                            |
| Email log                         | Chair and above                           | S-142                                                                        |
| Reviewers and invitations         | Chair and above                           | S-098, S-130                                                                 |
| Members                           | Chair (view); organiser and above (roles) | S-129, S-131, S-132. Adds search by name or email                            |
| **Running the conference**        |                                           |                                                                              |
| Registration (kept)               | Organiser and above, if on                | S-114                                                                        |
| Student proof                     | Organiser and above, if on                | S-117                                                                        |
| Email templates                   | Organiser and above                       | S-143                                                                        |
| Outreach                          | Organiser and above, if on                | S-134, S-135, S-141                                                          |
| Settings: Dates and phases        | Organiser and above                       | S-121                                                                        |
| Settings: Features (new)          | Organiser and above                       | Nothing. Switches each module on or off                                      |
| Settings: Review form (new)       | Organiser and above                       | Nothing. The form builder                                                    |
| Settings: Fees; Tracks            | Organiser and above, if on                | S-122, S-127                                                                 |
| Settings: Appearance (new)        | Organiser and above                       | Nothing. Style, theme and brand colour (D9)                                  |
| Settings: Integrations; Audit log | Organiser and above                       | S-123, S-144                                                                 |

### Not built

- **Bidding and conflicts:** S-075, S-079, S-080, S-082 and S-097 (decision D15).
- **Pages that only forward somewhere else:** S-026, S-078, S-094, S-102, S-113, S-119, S-120, S-128 and S-133. The local analytics preview S-029 is also cut.
- **The marketing home page** S-001 is left for Phase 5.

### Every task has a screen

| Task from the screen inventory                                | Screen                                           |
| ------------------------------------------------------------- | ------------------------------------------------ |
| Join a conference from its submit link                        | Submit to a conference                           |
| Create an account and confirm the email address               | Create an account                                |
| Submit a paper                                                | Submit a paper                                   |
| Find my papers                                                | Home; My papers                                  |
| Follow one paper through to registration and payment          | Paper page                                       |
| Catch up on what changed                                      | Updates                                          |
| Accept or decline an invitation                               | Reviewer invitation; Decline an invitation; Home |
| Set a name and password after arriving by invitation          | Reviewer invitation; Profile and security        |
| See what I have to review and what is due first               | My reviews; Home                                 |
| Read a paper and write the review                             | Review form                                      |
| Create a conference                                           | Create a conference                              |
| Set dates, blinding and fees                                  | Settings: Dates and phases; Fees; Tracks         |
| See where the conference stands                               | Overview                                         |
| Invite reviewers                                              | Reviewers and invitations                        |
| Assign papers to reviewers; track reviews and chase late ones | Reviews                                          |
| Decide on papers and send the decisions                       | Decisions                                        |
| Follow registrations and check student proofs                 | Registration; Student proof                      |
| Promote the conference                                        | Outreach                                         |
| Check and edit the emails the product sends                   | Email log; Email templates                       |
| Manage who has which role                                     | Members                                          |
| Connect a bot or the phone app                                | Settings: Integrations                           |
| Look up what was done and when                                | Settings: Audit log                              |

## 3. The paper page

Agreed with the owner on 2026-11-30 (card P3-12). The boards as approved are on the "Paper page" page of the Redesign Directions canvas, in four states: an author just after submitting, asked to revise, and after acceptance, and a chair during review.

This is the busiest screen in the product and where most emails link. Today it is six tabs that all show, even when empty or not yet available.

### One page, top to bottom

| Part               | What it shows                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Header             | The paper's number, track, status, title and authors                                                                                                                     |
| Where the paper is | A strip of steps: submitted, in review, decision, and whichever of revise, register and final version apply. Done steps, the current step and later steps look different |
| Next step          | One card with the single thing to do and its deadline, or a plain statement that there is nothing to do now                                                              |
| Sections           | Only the ones that apply, newest and most urgent first                                                                                                                   |
| The submission     | Abstract, keywords and the PDF, always last                                                                                                                              |
| Withdraw           | A quiet button at the bottom                                                                                                                                             |

### Sections, and when each exists

| Section       | Exists when                                                  | Who sees it                                                                                                   |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Reviewers     | The paper is in review                                       | Chair and above. Names, status, and a link into the Reviews workspace                                         |
| Decision      | A decision has been sent to the authors                      | Authors; chair and above see it as soon as it is recorded                                                     |
| Your revision | A revision has been requested and the revisions module is on | Authors. The upload and a note on what changed, saved as it is typed                                          |
| Your response | The author response module is on and the response is open    | Authors                                                                                                       |
| Registration  | The paper is accepted and the registration module is on      | Authors. Chairs do not see money (decision D22)                                                               |
| Final version | The paper is accepted and the final versions module is on    | Authors; chair and above                                                                                      |
| Reviews       | Reviews have been shared with the authors                    | Authors, without reviewer names. Chair and above see every review with names, and whether they are shared yet |

A section whose module is off does not exist, for anyone (decision D18). The steps strip follows the same rule.

### Rules

- **The next step card is the only place that tells the reader what to do.** Its button jumps to the section that does it.
- **A link from an email lands on the section it is about,** not at the top of the page.
- **Authors never see reviewer names.** An organiser or chair who is an author of the paper sees it as an author.
- **Withdrawing opens a warning modal that asks for a reason.** It replaces typing the word WITHDRAW. Where an author may not withdraw at that stage, the button is replaced by a line saying who to contact.
- **Earlier cycles** of reviews and versions sit inside their section, collapsed, newest first.

### What it replaces

| Today                                         | In the new page                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| Overview tab (S-045)                          | The header, the steps strip and the next step card                         |
| Submission tab (S-046)                        | The submission, at the bottom                                              |
| Revised manuscript form (S-047)               | The "Your revision" section                                                |
| Reviews tab (S-048)                           | The Reviews section                                                        |
| Rebuttal tab (S-049)                          | The "Your response" section, with autosave                                 |
| Camera-ready tab (S-050)                      | The Final version section                                                  |
| Registration tab (S-051) and checkout (S-052) | The Registration section. The payment provider's own window stays as it is |
| Withdraw form (S-053)                         | The Withdraw modal                                                         |

Not drawn on the canvas: the "Your response" section. It follows the same pattern as "Your revision".

## 4. Missing screens

Agreed with the owner on 2026-11-30 (card P3-13). The boards as approved are on the "Missing screens" page of the Redesign Directions canvas. These four screens either do not exist today or exist only in pieces.

### Profile and security

Opened from the account menu by anyone signed in. Today there is only a page to switch sign-in codes on (S-008), and a reviewer who skips the first-visit step has nowhere to set a name or password.

| Part                    | What it does                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Your details            | Name and affiliation. The email address is shown but cannot be changed here; the page says to ask an organiser                |
| Research fields         | Add and remove fields. Organisers see them when choosing reviewers (decision D21)                                             |
| Password                | Change it, or set one for the first time after joining from an invitation (decision D20)                                      |
| Sign-in codes           | Switch the emailed code on or off. It cannot be switched off by a chair, an organiser or an organisation admin (decision D22) |
| Where you are signed in | Shows the number of devices, with "Sign out everywhere else"                                                                  |

### Members

Under People, for chairs (view only) and organisers and above (roles). It replaces four pages (S-129 to S-132), and granting a role no longer needs a raw user ID.

- **One list of everyone in the conference,** with chips for Everyone, Organisers, Chairs, Reviewers and Authors.
- **Search by name or email.**
- **People who were invited and have not answered appear too,** marked as such.
- **A side panel for one person** shows their roles as tick boxes with one line on what each role does. Author is not a tick box: it comes from submitting a paper.
- **A warning before giving a role that needs sign-in codes,** saying the person will be asked to switch them on.
- **Add a person** by email and **Remove from conference.**

### Submit to a conference

The page an author lands on from a conference's submit link, before signing in. It replaces Join as author (S-016), which does not name the conference.

- Names the conference and who is inviting submissions, with its dates and place.
- Shows when submissions close and when decisions are due.
- Says in one sentence what submitting involves.
- Two buttons: create an account, or sign in.
- Links to the conference's own website for the call for papers, topics and fees (decision D16).

### Reviewer invitation

The one page for a reviewer invitation, as decided in D20. It replaces five pages (S-017 to S-021).

- **After one click on an emailed invitation** the person is signed in and the invitation is accepted. The page confirms it and names the conference and who invited them.
- **It asks for a name,** and optionally research fields and a password.
- **"This wasn't meant for me"** leads to declining.
- **When the link fails,** the same card says why and what to do: the invitation expired, the link was already used, the invitation was withdrawn, or it was sent to a different address from the one signed in.

### What these need on the server

For Phase 4; none of it is made in Phase 3.

| Need                                                                                        | Today                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A person can change their own name, affiliation and research fields                         | Name only, at first sign-in                                                                                                                                                                                 |
| Set a first password without the "forgot password" route                                    | Not possible                                                                                                                                                                                                |
| Switch sign-in codes off                                                                    | They can only be switched on                                                                                                                                                                                |
| List the devices signed in and sign the others out                                          | No such list                                                                                                                                                                                                |
| Search members by name or email, across roles                                               | Lists per role, no search **Done in Phase 4: `q` on `GET /conferences/:id/members`.**                                                                                                                       |
| Add a person who has no account yet                                                         | A role can go only to someone with an account. This needs an invitation by email, which is new work **Done in Phase 4: `POST /conferences/:id/members/add`. An invitation now carries the roles it gives.** |
| Remove a person from a conference                                                           | Roles are removed one at a time **Done in Phase 4: `POST /conferences/:id/members/remove`.**                                                                                                                |
| A place for the conference on its profile                                                   | Dates exist; a place does not                                                                                                                                                                               |
| The submit link's page can read the conference's name, dates and website without signing in | It reads less than this today                                                                                                                                                                               |
