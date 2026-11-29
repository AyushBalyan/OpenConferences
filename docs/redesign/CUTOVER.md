# Cutover list

Everything the redesign leaves in place on purpose and that has to be removed, switched or run when `redesign` is merged into `main` (Phase 6). Each Phase 2 step adds what it leaves behind. The step-by-step plan for the day itself is written in Phase 6 from this list.

Ground rule 2.3 is why this list exists: a destructive change happens in two steps, and the second step waits here.

## Remove in the same change that merges `redesign` into `main`

| What                                              | Where                                                                                                            | Why it exists                           | From |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ---- |
| The local-database guard                          | `packages/config/src/env/local-only.ts`, the check in `packages/db/src/index.ts`, `packages/db/prisma.config.ts` | Stops redesign code reaching production | D10  |
| The redesign environment file in database scripts | `packages/db/package.json` scripts that name `.env.redesign`                                                     | Same                                    | D10  |

## Safe to leave

| What                                | Where                  | Why                                                                                 |
| ----------------------------------- | ---------------------- | ----------------------------------------------------------------------------------- |
| The rule that skips Vercel previews | `apps/web/vercel.json` | It names the `redesign` and `rd/` branches only, so it does nothing on `main` (D13) |

## Rehearse before the day

- Restore a copy of production into a rehearsal database and run every redesign migration against it (Phase 6, card P6-1). `infra/redesign/rehearse-migrations.sh` does the same on invented data on every pull request, so the real rehearsal should hold no surprises.

## Old columns and tables to drop after cutover

Nothing yet. Phase 2 adds here every column, table and trigger it stops using but does not drop.

## Values to copy from the server environment

Nothing yet. Phase 2 adds here every setting that moves from a deployment variable to an organisation or a conference, with the script that copies the live value.

## Old addresses and fields to retire with `apps/web`

Nothing yet. Phase 2 adds here every API field and address it keeps only so the current web app keeps working.
