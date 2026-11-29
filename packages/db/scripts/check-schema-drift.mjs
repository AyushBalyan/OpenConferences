// Fails when prisma/schema.prisma and the migrations disagree in a new way.
//
// Migrations here are written by hand, so nothing else notices when a column
// is added to one and forgotten in the other. This compares a migrated
// database with the schema file and checks the differences against the ones
// already known and accepted, which are listed in
// prisma/schema-drift.baseline.txt.
//
//   pnpm db:schema:drift             check
//   pnpm db:schema:drift -- --update accept the current differences
//
// DATABASE_URL must point at a local database with every migration applied.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const baselinePath = `${root}prisma/schema-drift.baseline.txt`;
const url = process.env.DATABASE_URL;

if (!url) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}
const host = new URL(url).hostname;
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
  console.error('Refusing: the schema check only runs against a local database.');
  process.exit(1);
}

const output = execFileSync(
  'pnpm',
  [
    'exec',
    'prisma',
    'migrate',
    'diff',
    '--from-url',
    url,
    '--to-schema-datamodel',
    'prisma/schema.prisma',
  ],
  { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
);

// Keep the lines that describe a difference, and drop the detail in brackets
// after "Altered column": its wording differs between Postgres versions.
const current = output
  .split('\n')
  .map((line) => line.trimEnd())
  .filter((line) => /^\s*\[[*+-]\]/.test(line))
  .map((line) => line.replace(/^(\s*\[\*\] Altered column `[^`]+`).*$/, '$1'))
  .join('\n');

if (process.argv.includes('--update')) {
  writeFileSync(baselinePath, `${current}\n`);
  console.log(`Wrote ${baselinePath}`);
  process.exit(0);
}

const baseline = readFileSync(baselinePath, 'utf8').trimEnd();
if (current === baseline) {
  console.log('The schema file matches the migrations, apart from the accepted differences.');
  process.exit(0);
}

const before = new Set(baseline.split('\n'));
const after = new Set(current.split('\n'));
console.error('prisma/schema.prisma and the migrations disagree in a new way.\n');
for (const line of after) if (!before.has(line)) console.error(`  new:   ${line.trim()}`);
for (const line of before) if (!after.has(line)) console.error(`  gone:  ${line.trim()}`);
console.error(
  '\nFix the schema file or the migration so they agree. If the difference is intended,' +
    '\nrun: pnpm db:schema:drift -- --update',
);
process.exit(1);
