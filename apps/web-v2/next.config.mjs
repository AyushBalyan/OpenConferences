import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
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

if (!process.env.VERCEL && process.env.SKIP_ENV_FILE !== 'true') {
  loadRedesignEnv(path.join(monorepoRoot, '.env.redesign'));
}

// A Git preview has its own host. Production still requires the canonical URL.
if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL) {
  process.env.NEXT_PUBLIC_WEB_URL ||= `https://${process.env.VERCEL_URL}`;
}

if (process.env.VERCEL) {
  for (const key of [
    'NEXT_PUBLIC_API_URL',
    'NEXT_PUBLIC_WEB_URL',
    'NEXT_PUBLIC_SUPPORT_EMAIL',
    'NEXT_PUBLIC_PRODUCT_NAME',
  ]) {
    if (!process.env[key]?.trim()) throw new Error('Missing deployment variable ' + key);
  }
  for (const key of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_WEB_URL']) {
    if (new URL(process.env[key]).protocol !== 'https:') throw new Error(key + ' requires HTTPS');
  }
}

// Only offer downloads for a conference with a complete pair of public assets.
const assets = new Set(readdirSync(path.join(__dirname, 'public')));
const templateSlugs = [...assets]
  .filter((file) => file.endsWith('-latex-template.zip'))
  .map((file) => file.slice(0, -'-latex-template.zip'.length))
  .filter((slug) => /^[a-z0-9-]+$/.test(slug) && assets.has(slug + '-word-template.zip'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_TEMPLATE_SLUGS: templateSlugs.join(',') },
  outputFileTracingRoot: monorepoRoot,
  // Addresses that emails already point at. The query, which carries the
  // link's token, is passed on.
  async redirects() {
    return [
      ...Object.entries({
        '/sign-up': '/account/create',
        '/forgot-password': '/account/forgot-password',
        '/me/dashboard': '/',
        '/dashboard': '/',
        '/dashboard/conferences/:id/submissions/:paper': '/c/:id/papers/:paper',
        '/dashboard/conferences/:id/reviews/my-assignments': '/c/:id/my-reviews',
        '/dashboard/conferences/:id/reviews/assignments/:assignment':
          '/c/:id/my-reviews/:assignment',
        '/dashboard/conferences/:id/reviews/reviewers': '/c/:id/reviews',
        '/dashboard/conferences/:id/submissions': '/c/:id/submissions',
        '/dashboard/conferences/:id': '/c/:id',
      }).map(([source, destination]) => ({ source, destination, permanent: false })),
      { source: '/reset-password', destination: '/account/reset-password', permanent: false },
      // An emailed reviewer invitation, with its sign-in link.
      { source: '/join/reviewer', destination: '/invitation', permanent: false },
      // The decline link. Its token is after the "#", which the browser carries over.
      { source: '/reviewer-invite/decline', destination: '/invitation/decline', permanent: false },
    ];
  },
};

export default nextConfig;
