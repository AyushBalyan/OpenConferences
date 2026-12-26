/**
 * Conference dates live in phase rows (decision D19). The old columns stay in
 * the database until cutover, but only the files named in `ignores` may name
 * them: the older settings save, the older response fields, and the type that
 * hides them from everything else.
 *
 * `reviewDueAt`, `rebuttalDueAt` and the two submission dates are not listed,
 * because review cycles and the status rule use the same names for their own
 * fields. Paths are relative to the package that uses this.
 */
export function noLegacyConferenceDates(allowedFiles = []) {
  return {
    files: ['src/**/*.ts'],
    ignores: ['**/*.test.ts', ...allowedFiles],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Identifier[name=/^(biddingOpensAt|biddingClosesAt|decisionDueAt|cameraReadyDueAt|registrationDueAt)$/]',
          message:
            'Read conference dates from its phases (phaseClosesAt, phaseOpensAt in @openconferences/db), not from the old date columns.',
        },
      ],
    },
  };
}
