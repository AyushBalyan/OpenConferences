# Test kit

Shared set-up for the API integration tests. Start a new test file from here instead of copying set-up code from another test.

| Helper                                                        | What it gives you                                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `bootTestApp()`                                               | The whole API, started the way the tests expect                         |
| `createUserWithSession(app, email, name)`                     | A user who is signed in, with the cookie to send                        |
| `createOrganization()`                                        | An organisation                                                         |
| `createConference({ organizationId, preset })`                | A conference with its main track                                        |
| `grantRoles({ userId, organizationId, conferenceId, roles })` | Roles in a conference, or across the organisation                       |
| `asApiRole(fn)`                                               | Runs `fn` under the restricted database role the API uses in production |
| `completeReview()`                                            | A review with every part filled in                                      |

## Conference presets

- **`default`:** what creating a conference through the API produces. Nothing configured, no dates, one main track.
- **`legacy`:** a conference set up the way the live ones are: every date set, a full fee schedule, and the registration deadline held in two places with different values.

A test that passes under `legacy` before a Phase 2 change must still pass under `legacy` after it. That is how the phase shows existing conferences keep behaving as they do today.

## Access rules

The tests connect as the database owner, which bypasses row-level security. A test whose result depends on the access rules has to wrap the request in `asApiRole`.

## Running

```bash
infra/testing/local-test-db.sh test
```

Tests that sign in need Redis on `127.0.0.1:6379`. The script starts one if a Redis server is installed; CI provides its own.
