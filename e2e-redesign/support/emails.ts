import { execFileSync } from 'node:child_process';

/**
 * No email is sent in tests. The API keeps a row for every email it sends, so
 * a test reads the newest one of a kind that was sent to an address.
 */
async function emailedHtml(templateKey: string, email: string, since: Date): Promise<string> {
  const [command, ...args] = (process.env.E2E_PSQL ?? 'infra/redesign/db.sh psql').split(' ');
  if (!/^[\w.+@-]+$/.test(email) || !/^[\w.]+$/.test(templateKey))
    throw new Error('Unexpected characters in the email lookup');
  const sql =
    `select "renderedHtml" from notification_logs ` +
    `where "templateKey" = '${templateKey}' and "toEmail" = '${email}' ` +
    `and "createdAt" >= '${since.toISOString()}' ` +
    `order by "createdAt" desc limit 1`;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const html = execFileSync(command!, [...args, '-Atc', sql], { encoding: 'utf8' });
    if (html.trim()) return html;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No ${templateKey} email found for ${email}`);
}

/** The 6-digit code in the newest email of this kind sent since `since`. */
export async function emailedCode(
  templateKey: 'auth.email_verify' | 'auth.mfa_otp',
  email: string,
  since: Date,
): Promise<string> {
  const html = await emailedHtml(templateKey, email, since);
  const text = html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ');
  const code = text.match(/(?<![\d#])\d{6}(?!\d)/)?.[0];
  if (!code) throw new Error(`No code found in the ${templateKey} email for ${email}`);
  return code;
}

/** The path and query of the "choose a new password" link in the newest reset email. */
export async function emailedResetLink(email: string, since: Date): Promise<string> {
  const html = await emailedHtml('auth.password_reset', email, since);
  const href = html.match(/href="([^"]*reset-password\?token=[^"]*)"/)?.[1];
  if (!href) throw new Error(`No reset link found in the email for ${email}`);
  const url = new URL(href.replace(/&amp;/g, '&'));
  return `${url.pathname}${url.search}`;
}

/**
 * The accept and decline links in the newest invitation email to an address,
 * each as a path the test can open. Invitation emails are stored sealed,
 * because they carry a sign-in link; the test opens the seal with the same
 * secret the API uses.
 */
export async function emailedInvitationLinks(
  email: string,
  since: Date,
): Promise<{ accept: string; decline: string }> {
  const sealed = (await emailedHtml('reviewer.invitation', email, since)).trim();
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('Run these tests with infra/redesign/e2e.sh');
  const html = execFileSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "import { openInvitationMail } from './dist/reviewer-invitations.js';" +
        "let sealed = ''; process.stdin.setEncoding('utf8');" +
        'for await (const chunk of process.stdin) sealed += chunk;' +
        'process.stdout.write(openInvitationMail(sealed, process.env.BETTER_AUTH_SECRET));',
    ],
    { cwd: 'packages/db', input: sealed, encoding: 'utf8', env: process.env },
  );
  const path = (pattern: RegExp, name: string): string => {
    const href = html.match(pattern)?.[1];
    if (!href) throw new Error(`No ${name} link found in the invitation email for ${email}`);
    // A link written out in a sentence may be followed by its full stop.
    const url = new URL(href.replace(/&amp;/g, '&').replace(/\.$/, ''));
    return `${url.pathname}${url.search}${url.hash}`;
  };
  return {
    accept: path(/href="([^"]*\/join\/reviewer\?[^"]*)"/, 'accept'),
    // The decline address is written out in the text, not behind a button.
    decline: path(/(https?:\/\/[^\s"<]*\/reviewer-invite\/decline#[^\s"<]*)/, 'decline'),
  };
}
