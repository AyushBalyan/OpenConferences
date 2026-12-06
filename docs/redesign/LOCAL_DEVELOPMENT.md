# Local development

How to run the redesign on your own machine. It uses local services only and cannot reach production.

## Start everything

From the root of a checkout of the `redesign` branch:

```bash
pnpm redesign:dev
```

That one command:

1. installs dependencies if they are missing;
2. starts a local Postgres and creates the `openconferences_redesign` database on first run;
3. applies the migrations;
4. adds the invented organisation and conference if they are not there yet;
5. starts the API, the worker and `apps/web-v2`.

| What        | Where                                                                   |
| ----------- | ----------------------------------------------------------------------- |
| Health page | <http://localhost:3100/health>                                          |
| API         | <http://localhost:3101/api/v1> (`/healthz`, `/readyz`)                  |
| Database    | `postgresql://openconferences@127.0.0.1:55433/openconferences_redesign` |

The ports differ from the main checkout (web on 3000, API on 3001, Postgres on 5432), so the live product and the redesign can run side by side.

Stop with `Ctrl+C`. The database keeps running; stop it with `pnpm redesign:db stop`.

The web app runs under Turbopack (`next dev --turbopack`). A screen is compiled the first time it is opened after a start, which takes about a second; after that it opens at once. A production build (`pnpm --filter @openconferences/web-v2 build`) lists every screen inside a conference as static: each is built once per address and served from the cache, not rendered on the server for every click.

### What you need installed

- Node 22 and pnpm 9 (`corepack enable`).
- The Postgres 16 or 17 command line tools, for example `brew install postgresql@17`. Set `PG_BIN` to their `bin` directory if they are not found.

Docker is not needed.

## The environment file

Settings live in `.env.redesign` at the repository root. It is committed, because every value is a local address or a placeholder and none is a secret. Do not add real credentials to it.

- The API, the worker, `apps/web-v2` and the database scripts read `.env.redesign`. Nothing on this branch reads the root `.env`, which points at production.
- A variable that is already exported in your shell wins over the file.
- Email has no provider key, so the worker logs each email and sends nothing. Payments have no gateway keys, so the mock provider is used.

## The guard against a non-local database

On this branch the API, the worker and migrations refuse to run when `DATABASE_URL` is not a Postgres URL on `localhost`, `127.0.0.1` or `::1`. For example:

```bash
DATABASE_URL=postgresql://user@db.example.com:5432/postgres pnpm redesign:dev
```

stops at its first step, before anything connects, with:

```text
Refusing to start: DATABASE_URL points at "db.example.com", which is not a local database.
The redesign branch only runs against a local Postgres (localhost, 127.0.0.1 or ::1).
```

The message names the host and never prints the URL, so a password cannot end up in a log.

The check runs in three places, so there is no path around it:

| Where                                | What it stops                                                  |
| ------------------------------------ | -------------------------------------------------------------- |
| `getConfig()` in `packages/config`   | The API and the worker, before they open any connection        |
| The database client in `packages/db` | Anything else that loads the client: seeds and one-off scripts |
| `packages/db/prisma.config.ts`       | Every Prisma command: `migrate`, `db execute`, `studio`        |

It also refuses a local URL that carries a connection option able to redirect the connection, such as `host`.

There is no setting that turns the guard off. It is removed in the cutover (decision D10).

What it cannot see: a tunnel or port forward that makes a remote database appear on `localhost`. Do not point one at production while working on this branch.

## The database

`infra/redesign/db.sh` (also `pnpm redesign:db <command>`) manages a Postgres server that belongs to the redesign only. It listens on `127.0.0.1:55433`, accepts no password because nothing outside this machine can reach it, and keeps its data in `~/.openconferences/redesign-postgres`, outside the repository.

| Command   | What it does                                         |
| --------- | ---------------------------------------------------- |
| `start`   | Starts the server; creates the database on first run |
| `stop`    | Stops the server                                     |
| `status`  | Says whether it is running                           |
| `migrate` | Applies the migrations                               |
| `seed`    | Adds the invented organisation and conference        |
| `psql`    | Opens a `psql` shell on the database                 |
| `url`     | Prints the database URL                              |

To start again from nothing, stop the server, delete `~/.openconferences/redesign-postgres` and run `pnpm redesign:dev`.

### Seed data

The seed adds one organisation, "Example Research Society", and one conference, "Example Conference on Open Research", with every setting at its default. Both are invented. It adds no users.

The seed keeps submissions open on that conference and prints its submit link each time it runs, for example `http://localhost:3100/submit/<token>`. Open that link to try the author's submit flow. Running the seed again changes nothing else.

### Demo data

`pnpm redesign:seed:demo` adds a second invented conference, "Example Symposium on Coastal Data", in the middle of reviewing: six papers at different points, and ten invented people covering every role. It prints who they are. Everyone signs in with the password in `DEMO_PASSWORD` in `.env.redesign`, which is a local placeholder. Running it again changes nothing.

The demo papers have no file in the file store, so "Open the PDF" fails for them.

### Trying the submit flow

1. Start Redis and MinIO (see below), then `pnpm redesign:dev`.
2. Open the submit link the seed printed. Use `localhost`, not `127.0.0.1`: sign-in cookies are tied to the name.
3. Create an account. No email is sent locally. The 6-digit code is in the newest row of `notification_logs`:

   ```bash
   infra/redesign/db.sh psql -Atc "select \"renderedHtml\" from notification_logs where \"templateKey\" = 'auth.email_verify' order by \"createdAt\" desc limit 1" | sed 's/<[^>]*>/ /g' | grep -oE '[0-9]{6}' | head -1
   ```

4. Fill in the form and upload any PDF. The file check runs in the worker and takes a few seconds; with no virus scanner running locally it passes every file whose name does not contain "eicar" or "infected".

## Redis and object storage

The health page works without either. Signing in needs Redis, and uploading a file needs MinIO, so the submit flow needs both.

- **Redis** on port 6379. Any local Redis will do; the redesign uses database 7.
- **MinIO** on port 9000, for example `docker compose up -d minio` (Docker has to be running). MinIO's image can no longer be pulled from a public registry, so this works only where the image is already on the machine. Anywhere else, use another S3-compatible store on port 9000, as CI does: `docker run -d -p 9000:9090 adobe/s3mock`. The redesign uses its own bucket, `openconferences-redesign`, which has to be created once before the first upload:

  ```bash
  docker run --rm --network container:openconferences-minio --entrypoint /bin/sh minio/mc -c "mc alias set local http://127.0.0.1:9000 minioadmin minioadmin && mc mb --ignore-existing local/openconferences-redesign"
  ```

## Tests

- `pnpm test` in a package runs its tests. In `apps/api` that means the integration tests, which need a database, so run them through the script below.
- API tests run against the local test database, never the redesign database and never production: `infra/testing/local-test-db.sh test`. Add a file path to run one file. The script also prepares four separately named databases that some test files insist on; without them those files are skipped without a word.
- Tests that sign in need Redis on `127.0.0.1:6379`. The script starts one if a Redis server is installed and none is listening, and stops it again on `stop`. It looks in `REDIS_BIN`, then `~/.openconferences/redis/bin`, then on `PATH`. Without Redis those tests fail locally and are checked by CI.
- New API tests start from the shared helpers in `apps/api/test/kit` (see its README).
- Browser tests for `apps/web-v2` run with `pnpm redesign:e2e`. They drive the installed Chrome through the author's submit flow against the real API, worker, database, Redis and MinIO; nothing is mocked. The script starts the servers if `pnpm redesign:dev` is not already running, and stops the ones it started. The tests are in `e2e-redesign/`, and CI runs them on every pull request into `redesign`.

## Safety checks

| Check               | Command                                       | What it catches                                                                                        |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Access rules        | part of the API tests (`rls-catalog.test.ts`) | A table with no row-level security, or no rule for one of the two database roles                       |
| Schema file         | `pnpm db:schema:drift`                        | A migration and `schema.prisma` that disagree. Migrations are written by hand, so nothing else notices |
| Migration rehearsal | `infra/redesign/rehearse-migrations.sh`       | A redesign migration that fails on existing data or changes how an existing conference is stored       |

The rehearsal builds a scratch database with only the migrations production has, loads invented conferences in the shapes the audit found, applies the redesign's migrations and runs `infra/redesign/rehearsal/assert.sql`. A step that adds a backfill adds its rows to `fixture.sql` and its checks to `assert.sql`.

Migrations are written by hand (or with `prisma migrate diff`) and applied with `pnpm redesign:db migrate`. `prisma migrate dev` does not work here.

## Continuous integration

`.github/workflows/redesign-ci.yml` runs on every pull request into `redesign`: the three safety checks above, lint, typecheck and tests, against throwaway containers on the runner. It builds no image and deploys nothing. The workflows that release `main` are separate files, limited to `main`, and unchanged.
