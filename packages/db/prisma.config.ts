import { defineConfig } from 'prisma/config';
import { assertLocalDatabaseUrlIfSet } from '../config/src/env/local-only';

// Redesign guard: every Prisma CLI command run from this package (migrate,
// db execute, studio, ...) stops here when DATABASE_URL is not local.
// The source file is imported directly so the check works before any
// workspace package has been built. Commands that need no database, such as
// `prisma generate`, run without the variable.
// Only the protected main release job runs these two owner commands.
const ownerDeploy =
  process.env.GITHUB_ACTIONS === 'true' &&
  process.env.GITHUB_REF === 'refs/heads/main' &&
  process.env.OC_RELEASE_PROCESS === 'migrate' &&
  process.env.SKIP_ENV_FILE === 'true' &&
  [
    'db execute --file prisma/predeploy.sql --schema prisma/schema.prisma',
    'migrate deploy',
  ].includes(process.argv.slice(2).join(' '));
if (!ownerDeploy) assertLocalDatabaseUrlIfSet(process.env.DATABASE_URL);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
});
