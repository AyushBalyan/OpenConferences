# Cutover list

Everything the redesign leaves in place on purpose and that has to be removed, switched or run when `redesign` is merged into `main` (Phase 6). Each Phase 2 step adds what it leaves behind. The step-by-step plan for the day itself is written in Phase 6 from this list.

Ground rule 2.3 is why this list exists: a destructive change happens in two steps, and the second step waits here.

## Remove in the same change that merges `redesign` into `main`

| What                                              | Where                                                                                                            | Why it exists                           | From |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ---- |
| The local-database guard                          | `packages/config/src/env/local-only.ts`, the check in `packages/db/src/index.ts`, `packages/db/prisma.config.ts` | Stops redesign code reaching production | D10  |
| The redesign environment file in database scripts | `packages/db/package.json` scripts that name `.env.redesign`                                                     | Same                                    | D10  |

## Safe to leave

| What                                | Where                              | Why                                                                                                                                             |
| ----------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| The rule that skips Vercel previews | `apps/web/vercel.json`             | It names the `redesign` and `rd/` branches only, so it does nothing on `main` (D13)                                                             |
| `PAYMENTS_TEST_CHECKOUT`            | `packages/config/src/env/index.ts` | It gives local development and the browser tests a checkout that moves no money. The API ignores it in production, and it must not be set there |
| `AUTH_RELAX_RATE_LIMITS`            | `packages/config/src/env/index.ts` | It lifts the per-minute sign-in limits for the browser tests. The API ignores it in production, and it must not be set there                    |

## Email links that the new app forwards

Emails already sent, and emails the API still writes, point at the addresses of the current web app. `apps/web-v2` forwards them (`apps/web-v2/next.config.mjs`), so a link in an old email keeps working after cutover. Phase 4 step 6 changes the API to write the new addresses; the forwards stay for the emails already in people's inboxes.

| Old address                                | Goes to                                 |
| ------------------------------------------ | --------------------------------------- |
| `/reset-password?token=…`                  | `/account/reset-password?token=…`       |
| `/join/reviewer?token=…&invitationToken=…` | `/invitation?token=…&invitationToken=…` |
| `/sign-in?reviewerInvite=…`                | `/invitation?invitationToken=…`         |
| `/reviewer-invite/decline#token=…`         | `/invitation/decline#token=…`           |

## Rehearse before the day

- Restore a copy of production into a rehearsal database and run every redesign migration against it (Phase 6, card P6-1). `infra/redesign/rehearse-migrations.sh` does the same on invented data on every pull request, so the real rehearsal should hold no surprises.

## Old columns and tables to drop after cutover

Each of these is no longer read or written by any code. It stays until the redesign is live, so that a merge from `main` cannot break on a missing column.

| What                                         | Stopped being used in | Note                                                                                                                        |
| -------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `users."organizationId"` and its foreign key | Step 9                | A person belongs to an organisation only through a membership. One row holds a value in production; it has a membership too |

## Old columns that are still written until cutover

These are different from the list above: they are still the place that is written, and the new rows are rebuilt from them. Dropping them is one change, made together.

| What                                                                                                                                                  | New home                               | Change to make                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | From         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| The nine date columns on `conferences` (`cfpOpensAt` to `registrationDueAt`), and `earlyBirdEndsAt` and `registrationDeadlineAt` inside `feeSchedule` | `conference_phases`, one row per phase | Make `PUT /conferences/:id/phases` write the rows directly, check there that a phase's module is on, drop the trigger `conferences_sync_phases` and its two functions, remove the type `LegacyConferenceDateColumn` and the private `loadConferenceRow` in `apps/api/src/tenancy/conference.service.ts` (the only API code that still reads the columns, for the old settings save and the old response fields), and the lint rule in `packages/config/eslint-legacy-dates.js`, then drop the columns and the two fee schedule keys. After that a phase can be given an opening date | Step 3a, D19 |

## Defaults and fallbacks to switch after cutover

Also decide at cutover: the trigger `conferences_first_review_form` gives every new conference its first review form in the database, so that conferences created by older code and by tests get one. Once every conference is created through the API it can move into the API and the trigger can go, together with the default of 1 on `reviews."formVersion"`.

Each of these keeps existing conferences, test fixtures and code merged from `main` behaving as they did. Once `redesign` is the only line, each one goes.

| What                                                                                                    | Where                                                              | Change to make                                                           | From    |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ | ------- |
| The default of `conferences.settings` holds the old limit of 2 papers per corresponding author          | Migration `20261129120000_settings_legacy_values`, `schema.prisma` | Set the default to `{}`. Existing rows keep their explicit value         | Step 2b |
| "Minimum reviews" is still read from the old review configuration when the setting has not been changed | `apps/api/src/tenancy/conference-settings.ts`                      | Copy any old value into the setting, then remove the fallback            | Step 2b |
| The default of `conferences.modules` lists everything an older conference could do                      | Migration `20261129130000_conference_modules`, `schema.prisma`     | Set the default to an empty list. Existing rows keep their explicit list | Step 5a |

## Values to copy from the server environment

Each of these moves from a deployment variable or a fixed value in code to an organisation or a conference. The existing organisation and its conferences need today's value written in, so they behave as they do now. The step that switches the reader over writes the script.

| Today                                                      | Goes to                                                                                                                                           | Reader switches in                                                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_CONTACT_EMAIL`                                       | Conference contact address                                                                                                                        | Done in step 7b: the conference's contact address, else the organisation's, is used where set; the variable stays as the fallback. Copy it into the organisation profile, then remove it |
| `MAIL_FROM_NAME`                                           | Organisation sender name                                                                                                                          | Done in step 7b: the organisation's sender name is used where set; the variable stays as the fallback. Copy it into the organisation profile, then remove it                             |
| `REGISTRATION_ADDITIONAL_GRACE_DAYS`                       | Conference setting `registration.graceDays`. Used as the fallback until a conference sets its own (`apps/api/src/tenancy/conference-settings.ts`) | Done in step 2b; copy the value and remove the variable at cutover                                                                                                                       |
| The time zone fixed in `packages/db/src/invoice-number.ts` | Organisation time zone                                                                                                                            | Done in step 10b. The migration gives organisations that have issued invoices the time zone they were numbered in, and pins their conferences to UTC so emails do not change             |

## Set for the new app before the day

`apps/web-v2` reads these when it is built. Until they are set, the screens say "OpenConferences" and show a placeholder address.

- `NEXT_PUBLIC_PRODUCT_NAME`: what the product is called, shown on Privacy and Terms.
- `NEXT_PUBLIC_SUPPORT_EMAIL`: the address Privacy and Terms tell people to write to.
- `NEXT_PUBLIC_WEB_URL`: the address people open the product at, named in Privacy and Terms.

Privacy and Terms were carried over word for word, with the product's name and contact address replaced by these settings. Have the text read again once the name is final.

## Changed for organisers in the new app

Things an organiser does differently after cutover. Tell them before the day.

- **Outreach lists are CSV files only.** Today's app also reads Excel files in the browser; the new one does not. A spreadsheet is saved as CSV first.
- **Creating a conference is for an admin of that organisation.** Today's server lets an admin of any organisation create a conference in another one. The redesign branch refuses it. The same fix is worth making on `main` before cutover.
- **A chair is not offered Integrations, Registration or Analytics.** The server already refused them; today's menu shows them anyway.
- **The submit link's address changes** from `/join/author?token=…` to `/submit/<token>`. The old address must keep forwarding (step 6 of Phase 4), since conferences have published it.
- **The bot API must be switched on** (`BOT_API_ENABLED` and `BOT_API_CURSOR_SECRET`) for the Integrations section to work. It is on in production today; check it is carried over.

## Email wording the existing organisation keeps

Every organisation that existed before Phase 2 holds its own copy of each platform email, so nothing it sends changed. That includes the reviewer invitation: the platform's invitation now greets the person by name, or with "Hello,", and describes the one-click acceptance (decision D20), but the existing organisation still sends its copy, which begins "Dear Professor,". To take the new wording after cutover, remove that organisation's copy of `reviewer.invitation`, or edit it.

## Check on the real copy before the day

- `MAIL_CONTACT_EMAIL` no longer has a default address in code (step 10b). Production must set it, or every organisation must have a contact address, before the redesign is deployed; otherwise the footer of each email names no address.

- Migration `20261129200000_notification_template_scopes` stops if the platform has two email templates with the same key and version. The rehearsal on invented data cannot show this; the rehearsal on a copy of production (P6-1) will. If it stops, keep the newest of each pair and run it again.

- Every chair, organiser and organisation admin must have sign-in codes switched on before the day. From Phase 4 the second sign-in step is required on every route they use in their conference, not only the ones that name their role, so one without codes would be refused even reading the conference. Check on the real copy: `select count(*) from users u where coalesce(u."twoFactorEnabled", false) = false and exists (select 1 from memberships m join role_grants g on g."membershipId" = m.id where m."userId" = u.id and g.role in ('CHAIR', 'ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN'))`. It should be zero.

## Chairs, on the real copy

Since decision D22 a chair runs reviews and decisions only. On the copy of production, check that nobody holds the chair role, as the audits found. If someone does:

- an integration they created stops working, because its keys need an organiser or organisation admin behind them. Have an organiser reauthorize it;
- they no longer see registrations, refunds, student proof, revenue or integrations. Give them the organiser role if they need those.

The current web app (`apps/web`) still offers a chair those menu items until it is removed; the server refuses them.

## Old addresses and fields to retire with `apps/web`

Every API field and address kept only so the current web app, or the payment account in use today, keeps working.

| What                                                                                                                   | Replaced by                                                                                            | When it can go                                                         | From    |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ------- |
| The nine date fields on the conference response, and the date fields of `PATCH /conferences/:id/settings`              | `GET` and `PUT /conferences/:id/phases`                                                                | With `apps/web`                                                        | Step 3a |
| `reviewConfig` on the conference response and in the old settings save                                                 | `GET` and `PUT /conferences/:id/review-form`, and the setting `review.minimumReviews`                  | With `apps/web`                                                        | Step 4b |
| `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature` when confirming a payment                          | `providerPaymentId`, `providerOrderId` and `signature`, which are accepted now                         | With `apps/web`                                                        | Step 8b |
| The shared notification address `/webhooks/razorpay`                                                                   | `/webhooks/payments/:accountId`, one per payment account                                               | After the provider's dashboard is pointed at the account's own address | Step 8b |
| The payment account rows labelled "Platform account", which stand for the keys in the server environment               | An account each organisation connects itself, with its keys stored encrypted                           | Phase 5                                                                | Step 8b |
| `POST /reviewer-invitations/accept-pending`, which accepts every pending invitation from every organisation on sign-in | `POST /reviewer-invitations/accept-from-link` and the `/me/reviewer-invitations` routes (decision D20) | With `apps/web`                                                        |
