import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse as parseDotenv } from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(__dirname, '../..');

function loadSharedEnv(filePath) {
  try {
    const parsed = parseDotenv(readFileSync(filePath));
    delete parsed.NODE_ENV;
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // Optional env files are ignored when missing.
  }
}

// Monorepo: shared secrets live in repo-root .env; Next.js only reads apps/web by default.
// NODE_ENV is omitted so Next.js controls it (development vs production build).
if (process.env.SKIP_ENV_FILE !== 'true') {
  loadSharedEnv(path.join(monorepoRoot, '.env'));
  loadSharedEnv(path.join(__dirname, '.env.local'));
}

const CONFERENCE_REDIRECTS = [
  ['settings', 'settings/phases'],
  ['student-verifications', 'registrations/verifications'],
  ['members', 'members/organisers'],
  ['members/directory', 'members/organisers'],
  ['registrations', 'registrations/all'],
  ['reviews/coi', 'reviews/coi/declare'],
  ['reviews/assignments', 'reviews/assignments/current'],
  ['reviews/decisions', 'reviews/decisions/pending'],
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  output: 'standalone',
  // Invitation/authentication query strings can contain bearer credentials.
  logging: { incomingRequests: false },
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname,
  // Addresses that only lead on to a sub-tab. Sending people on from here
  // costs no function call; the pages of the same name stay as a fallback.
  async redirects() {
    const base = '/dashboard/conferences/:id';
    return CONFERENCE_REDIRECTS.map(([from, to]) => ({
      source: `${base}/${from}`,
      destination: `${base}/${to}`,
      permanent: false,
    }));
  },
};

export default nextConfig;
