import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse as parseDotenv } from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(__dirname, '../..');

// The redesign reads .env.redesign, never the root .env (which points at
// production). Variables already set in the environment win over the file.
// NODE_ENV is left to Next.js.
function loadRedesignEnv(filePath) {
  try {
    const parsed = parseDotenv(readFileSync(filePath));
    delete parsed.NODE_ENV;
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // The file is optional; CI sets the variables directly.
  }
}

if (process.env.SKIP_ENV_FILE !== 'true') {
  loadRedesignEnv(path.join(monorepoRoot, '.env.redesign'));
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: monorepoRoot,
  // Addresses that emails already point at. The query, which carries the
  // link's token, is passed on.
  async redirects() {
    return [
      { source: '/reset-password', destination: '/account/reset-password', permanent: false },
      // An emailed reviewer invitation, with its sign-in link.
      { source: '/join/reviewer', destination: '/invitation', permanent: false },
      // An invitation link shared by hand or made through the bot API.
      {
        source: '/sign-in',
        has: [{ type: 'query', key: 'reviewerInvite', value: '(?<invitation>.+)' }],
        destination: '/invitation?invitationToken=:invitation',
        permanent: false,
      },
      // The decline link. Its token is after the "#", which the browser carries over.
      { source: '/reviewer-invite/decline', destination: '/invitation/decline', permanent: false },
    ];
  },
};

export default nextConfig;
