# Performance baseline

How long the live site takes, measured, and what each change did to it. No ids or participant data are recorded here.

## How it is measured

| What                         | How                                                                                                                                                                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A tab, as a person sees it   | Paste `infra/perf/browser-timings.js` into the browser console on the live site, click through the tabs, run `copy(fresiPerf.report())`                                                                                            |
| The server's share of a call | The `Server-Timing` header on every API response: `conn` (waiting for a database connection), `db` (time in transactions, with their count), `app` (whole time on the server). The snippet reads it                                |
| Hosting, from outside        | `curl -sI` a tab twice and read `x-vercel-cache` and `x-vercel-id`                                                                                                                                                                 |
| One query                    | `infra/perf/local-perf-db.sh prepare`, then `explain`: a local database filled with invented data to about the size of a busy conference (300 papers, 900 reviews, 3,600 updates, 1,862 members), timed as the API's database role |

## 4 December 2026, before any change

### In production, from the browser

| Tab                                               | Time to settle | Where it went                                               |
| ------------------------------------------------- | -------------- | ----------------------------------------------------------- |
| Reviews › Bidding, first click                    | 10.5s          | The route request alone (function cold start)               |
| Decisions › Pending                               | 4.4s           | 14 calls; slowest 2.0s; three lists fetched page after page |
| Assignments                                       | 3.5s           | 11 calls; papers in three pages in a row (1.2s, 0.9s, 0.6s) |
| Overview, full page load                          | 2.9s           | Code ready at 1.2s, data by 2.0s, unread count until 2.9s   |
| Decisions › Recorded                              | 2.9s           | Members in five pages in a row; unread count 1.5s           |
| Paper detail                                      | 2.0s           | Six calls one after another                                 |
| Analytics                                         | 1.6s           | One call, 1.2s                                              |
| Submissions, Registrations, Tracks, Notifications | 1.0–1.3s       | Route 0.3s, one or two calls of 0.2–0.6s                    |

Single calls: the simplest took 160–190 ms, of which about 80 ms is network. The unread count took 1.5–2.0s. The same `rounds` request took 1.0s while four others ran and 0.25s alone.

### Hosting, from outside

- Every `/dashboard/conferences/[id]/…` route: `x-vercel-cache: MISS`, served Mumbai edge → Washington function, 0.31–0.48s warm.
- `/dashboard`: prerendered, served from the Mumbai edge in about 0.3s.
- API health check on an open connection: 80 ms. With one database query and a Redis ping: 85 ms.

### One query, locally, as the API's role

| Statement                                | Time     | Permission-function calls |
| ---------------------------------------- | -------- | ------------------------- |
| Unread count                             | 1,835 ms | about 10,700              |
| Every paper of the conference (300 rows) | 65 ms    |                           |
| Every assignment (900 rows)              | 177 ms   |                           |
| Every review (900 rows)                  | 178 ms   |                           |

The local unread count matches production's 1.5–2.0s, so the local database is a fair stand-in.

**What costs the time is the number of calls, not what each one scans.** Row-security rules call helper functions once per row. Making those functions use the membership index changed the unread count from 1,835 ms to 1,676 ms. Evaluating the rule once per statement changed it to 20 ms:

| Statement        | Per row (today) | Once per statement | Faster by |
| ---------------- | --------------- | ------------------ | --------- |
| Unread count     | 1,835 ms        | 20 ms              | 90 times  |
| Every paper      | 65 ms           | 0.9 ms             | 70 times  |
| Every assignment | 177 ms          | 0.8 ms             | 220 times |
| Every review     | 178 ms          | 0.8 ms             | 220 times |

Both trials were run inside a transaction that was rolled back; nothing was changed.

## After each stage

Results are added here as each stage of the plan is deployed.

### Stage 1, static tab pages (deployed 4 December 2026)

Measured from outside on the live site.

| Per tab click                       | Before                                          | After                       |
| ----------------------------------- | ----------------------------------------------- | --------------------------- |
| Route request on an open connection | 310–480 ms                                      | 88 ms (median of 7)         |
| Served from                         | Mumbai edge → Washington function, never cached | Mumbai cache (`HIT`)        |
| Cold start                          | 10.5s seen once                                 | none once a route is cached |

The first request for a route after a deployment builds it once (0.3–1.7s seen); later requests are cached. An address whose id is not a UUID shows the not-found page, with status 200.

### Stage 2, less fixed work per call

A simple conference list (`GET /conferences/:id/tracks`) opened four transactions; it now opens two, and each transaction sends one setup statement where it sent three. A test holds it at two. Production figures are added after it is deployed and measured.

### Stage 3, permission checked once per statement

Measured locally with the migration applied, as the API's database role.

| Statement                     | Before   | After   |
| ----------------------------- | -------- | ------- |
| Unread count                  | 1,835 ms | 10.7 ms |
| Every paper of the conference | 65 ms    | 0.5 ms  |
| Every assignment              | 177 ms   | 0.6 ms  |
| Every review                  | 178 ms   | 0.6 ms  |

Permission-function calls for the five statements together fell from about 23,000 to 13.

That access is unchanged was checked by comparing each of the 89 rewritten rule expressions with its original, row by row, as people in every role, a stranger, nobody and a nonsense id, with the right conference and organisation in context, a wrong one, none and a malformed one:

| Check                                                           | Comparisons | Differences |
| --------------------------------------------------------------- | ----------- | ----------- |
| Every row of the production-sized database, 315 contexts        | 28,035      | 0           |
| Sampled rows of the larger local test database, 210 contexts    | 18,690      | 0           |
| Stand-in rows for the tables with no rows locally, 315 contexts | 5,985       | 0           |

The scripts are in `infra/perf/rls-rewrite`. A shorter form of the same comparison runs with the tests (`rls-once-per-statement.test.ts`). Production figures are added after it is deployed.

### Stage 4, fewer requests per screen

Lists are fetched whole. The API accepted at most 100 rows per request, so a longer list came as several requests one after another; it now accepts 500, and the web app asks for 500. The bot API keeps its limit of 100.

| List (4 December figures) | Before                           | After     |
| ------------------------- | -------------------------------- | --------- |
| Papers                    | 3 requests in a row, 2.7s in all | 1 request |
| Members                   | 5 requests in a row              | 1 request |
| Rounds, decisions         | 3 requests in a row each         | 1 request |

The paper page sent five requests one after another (the paper, its reviews, the authors' response, the decision, the conference); they now go out together, so the page waits for the slowest one and not for the sum. The review dossier on Decisions does the same with its three.

A test in the web app checks that every list it fetches whole accepts a full page, so a list with its own lower limit cannot be asked for 500 by mistake. Production figures are added after it is deployed and measured.

### 5 December 2026, in production with stages 1 to 4 live

Measured the same way, from the browser, before stage 5.

| Tab                                | 4 December | 5 December | Data on screen at | What is left                                                     |
| ---------------------------------- | ---------- | ---------- | ----------------- | ---------------------------------------------------------------- |
| Reviews › Bidding, first click     | 10.5s      | 0.66s      | 0.47s             | One call of 0.43s, most of it the 47 KB answer travelling        |
| Decisions › Pending                | 4.4s       | 1.04s      | 1.03s             | Five calls together, each slowed to 0.7s; then three for a paper |
| Assignments                        | 3.5s       | 1.87s      | 1.87s             | The papers list: 1.4s for a 250 KB answer, then assignments      |
| Decisions › Recorded               | 2.9s       | 1.14s      | 0.74s             | Email logs, 0.3–0.4s in the database                             |
| Paper detail                       | 2.0s       | 0.80s      | 0.64s             | Five calls together in 0.2s, then the registration               |
| Analytics                          | 1.6s       | 0.76s      | 0.28s             | One call of 0.24s                                                |
| Submissions, Registrations, Tracks | 1.0–1.3s   | 0.63–0.76s | 0.17–0.25s        | One or two calls                                                 |

"Time to settle" runs until the last request of any kind ends, so it includes requests that draw nothing. "Data on screen at" is when the last API answer arrived.

Single calls: the simplest take 110–130 ms, of which about 80 ms is network; the server's share is 22–40 ms. The unread count takes 130–170 ms alone (it took 1.5–2.0s) and 380 ms when seven other calls run with it. No route request waited on a cold start.

What the server's own figures show, now that every answer carries them:

- **Calls slow each other down.** Alone, a call waits 3–8 ms for a database connection. In a batch of five or more, waits of 60–240 ms appear and time in the database triples (the papers list: 134 ms alone, 473 ms in a batch), while one call in the same batch can still get through in 113 ms. That is queueing for connections.
- **Large answers cost more to send than to make.** The papers list on Assignments is 250 KB compressed: the server finished in 0.34s and the browser had it after 1.4s. Answers of 47–49 KB (the paper pool, review coordination, the reviewer overview) add about 0.3s the same way.
- **Email logs are slow in the database:** 0.3–0.4s for a query that returns a handful of rows.

### Stage 5, data remembered for 30 seconds

The old web app fetched everything again on every tab entry. It now keeps the answers to fourteen read requests for 30 seconds: the conference and the conference list, tracks, members, papers and paper summaries, rounds, decisions, bids, review progress, review coordination and its summary, the analytics overview and the email templates. Going back to a tab inside that time makes no request for them.

Any save forgets everything, so your own change shows at once; so do signing in or out and the Refresh buttons. Another person's change to one of those lists can take up to 30 seconds to appear in a tab that is already open. The session, a single paper, registrations and payments, student proof, the inbox and its unread count, email logs, reviews and download links are never remembered.

Two requests for the same address at the same moment now share one request, which removes the repeated conference fetches several screens made.

### After the 5 December measurement

Two fixes the measurement pointed at.

**Paper summaries.** Assignments and Decisions list every paper but use only its id, title, number, status and version. They asked for the full list, which carries each paper's abstract, authors, versions and files: 250 KB compressed, 1.4s to arrive. They now ask for `paper-summaries`, which returns the same papers in the same order with those fields only, from one query.

**Email logs.** The list read the full HTML of every email from the database and then dropped it. Locally a page of a hundred logs went from 1,291 KB out of the database to 28 KB. The answer is unchanged.

Not changed yet: the size of the database connection pool. In a batch of five calls, waits for a connection reach 60–240 ms, which points at a pool of about three. The right size depends on how many processors the server has and on the connection limit of the database's pooler, neither of which the repository records.

### 5 December 2026, evening, with everything above live

The network between the browser and both hosts was unsteady during this run: single requests took seconds while the server reported a fraction of a second (review coordination, 5.0s against 0.17s on the server; a cached page from the web host, 2.2s). Times to settle are therefore not comparable with the morning. The server's own figures and the request counts are.

| What                                   | Morning                     | Evening                                  |
| -------------------------------------- | --------------------------- | ---------------------------------------- |
| Papers for Assignments and Decisions   | 250 KB, 0.34s on the server | 18 KB, 0.07–0.10s on the server          |
| Assignments, data on screen at         | 1.87s                       | 0.33–0.40s, three to six calls           |
| Decisions › Pending, data on screen at | 1.03s                       | 0.80s on a steady connection             |
| Going back to a tab within 30 seconds  | every call again            | no call for the remembered lists         |
| Overview, second visit                 | 8 calls                     | 1 call                                   |
| Paper detail                           | 6 calls                     | 5 calls; the conference is remembered    |
| Email logs on Decisions › Recorded     | 0.31–0.42s in the database  | 0.32–0.45s in the database: not improved |

Leaving the email body out of the email-log list did not make it faster. The list is filtered by template and read newest first, and the table had no index that includes the template, so Postgres read every log of the conference to find the few of one template. Locally, with 40,000 logs of which 250 match, that is 1,740 pages read; with an index on conference, template and time it is 23. Migration `20261205160000_notification_logs_template_index` adds it.

Still open after this run:

- **Calls in a batch still slow each other down.** On Decisions › Pending, rounds and review progress took 0.67s and 0.70s on the server together and 0.12–0.25s apart. The connection pool is unchanged.
- **Review coordination is 49 KB** and is asked for by the overview, Rounds and Decisions: 0.17–0.33s on the server, 0.57s to arrive on a steady connection.
- **A tab that makes no API call still settles at about 0.6s** by this measure. Something that is neither an API call nor a page is requested after each tab change. The snippet now records those requests so the next run names it.

### Why calls in a batch slow each other down

It is not the connection pool. The API runs on a server with two burstable processors, which gives it five database connections by default. Run locally against the production-sized database, the five calls of Decisions › Pending took 72 ms together with three connections, 72 ms with five and 70 ms with ten. The pool is left as it is.

It is processor time in the API. Each call builds a large answer, and together they compete for the two processors. Locally, per call:

| Answer              | Size before compression | Processor time |
| ------------------- | ----------------------- | -------------- |
| Review coordination | 713 KB                  | 50–61 ms       |
| Rounds              | 131 KB                  | 21 ms          |
| Review progress     | 121 KB                  | 25 ms          |

The same work takes several times longer on the server. Making these answers smaller reduces load on the server as well as waiting time; nothing here adds load.

**The overview's coordination summary.** The overview shows five counts and two deadlines and fetched the whole coordination ledger to get them. It now asks for `review-coordination/summary`, which reads each paper's status and its current cycle's assignments and nothing else. The ledger and the summary work out their flags through one shared function, and tests compare the two. Locally: 713 KB to 0.2 KB, and 61 ms of processor time to 26 ms. Rounds and Decisions still use the full ledger, because they show its rows.
