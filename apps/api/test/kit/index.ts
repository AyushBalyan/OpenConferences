/**
 * Shared helpers for the API integration tests.
 *
 * Start a new test file from here instead of copying set-up code from another
 * test: `bootTestApp`, `createUserWithSession`, `createOrganization`,
 * `createConference` (with a preset), `grantRoles`, `asApiRole` and
 * `completeReview`.
 */
export { bootTestApp } from './app.ts';
export { asApiRole } from './db-role.ts';
export { completeReview, type ReviewPayload } from './reviews.ts';
export {
  createConference,
  createOrganization,
  grantRoles,
  legacyFeeSchedule,
  setModules,
  uniqueSuffix,
  type ConferenceOverrides,
  type ConferencePreset,
  type TestConference,
  type TestOrganization,
  type TestRole,
} from './tenancy.ts';
export {
  cookieHeader,
  createUserWithSession,
  type CreateUserOptions,
  type SessionUser,
} from './users.ts';
