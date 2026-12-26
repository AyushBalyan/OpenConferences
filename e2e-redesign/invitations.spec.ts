import { expect, test, type Browser, type Page } from '@playwright/test';
import { emailedCode, emailedInvitationLinks } from './support/emails';

/**
 * Reviewer invitations as decided in D20: one page that accepts from the
 * emailed button, asks someone with a shared link to sign in, and says why a
 * link failed; declining without an account; and answering on Home.
 */

const demoPassword = process.env.DEMO_PASSWORD;
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3101/api/v1';
const SYMPOSIUM = 'Example Symposium on Coastal Data';

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const address = (who: string) => `e2e-${who}-${stamp}@example.org`;
const password = `e2e-${stamp}-${Math.random().toString(36).slice(2)}`;

interface Issued {
  /** The link an organiser shares by hand, as a path. */
  shared: string;
}
const issued: Record<'emailed' | 'shared' | 'declined' | 'home', Issued> = {
  emailed: { shared: '' },
  shared: { shared: '' },
  declined: { shared: '' },
  home: { shared: '' },
};
let issuedAt = new Date();

/** The organiser signs in, with the emailed code, and invites the four invented reviewers. */
async function invite(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const asked = new Date(Date.now() - 2000);
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill('organiser@example.org');
  await page.getByLabel('Password').fill(demoPassword!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.mfa_otp', 'organiser@example.org', asked));
  await page.getByRole('button', { name: 'Sign in' }).click();
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  const href = await card.getByRole('link', { name: 'Open' }).getAttribute('href');
  const conferenceId = href?.match(/^\/c\/([0-9a-f-]{36})/)?.[1];
  expect(conferenceId, 'the demo conference on the organiser’s Home').toBeTruthy();

  issuedAt = new Date(Date.now() - 2000);
  for (const [who, delivery] of [
    ['emailed', 'EMAIL'],
    ['shared', 'LINK_ONLY'],
    ['declined', 'EMAIL'],
    ['home', 'LINK_ONLY'],
  ] as const) {
    const answer = await page.evaluate(
      async ({ url, email, delivery }) => {
        const response = await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, delivery }),
        });
        return { status: response.status, body: (await response.json()) as unknown };
      },
      {
        url: `${apiUrl}/conferences/${conferenceId}/reviewer-invitations`,
        email: address(who),
        delivery,
      },
    );
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    const link = new URL((answer.body as { invitationUrl: string }).invitationUrl);
    issued[who].shared = `${link.pathname}${link.search}`;
  }
  await context.close();
}

async function createAccount(page: Page, name: string, email: string) {
  const started = new Date(Date.now() - 2000);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByLabel('Affiliation').fill('Delta University');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.email_verify', email, started));
}

test.beforeAll(async ({ browser }) => {
  expect(demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
  await invite(browser);
});

test('the button in an invitation email signs a new reviewer in and accepts', async ({ page }) => {
  const email = address('emailed');
  const links = await emailedInvitationLinks(email, issuedAt);

  // One click: no sign-in form, no second confirmation.
  await page.goto(links.accept);
  await expect(
    page.getByRole('heading', { name: 'Welcome. What should we call you?' }),
  ).toBeVisible();
  await expect(page.getByText(`You are now a reviewer for ${SYMPOSIUM}`)).toBeVisible();

  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await expect(page.locator('svg[data-illustration="manuscript"]')).toBeVisible();
  // The first visit asks for a name; a password is optional.
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByLabel('Your name').fill('Ada Okafor');
  await page.getByLabel('Password (optional)').fill('short');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Choose a password of at least 8 characters')).toBeVisible();
  await page.getByLabel('Password (optional)').fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('heading', { name: `You are a reviewer for ${SYMPOSIUM}` }),
  ).toBeVisible();

  await expect(page.getByRole('link', { name: 'My reviews' })).toHaveAttribute(
    'href',
    /\/my-reviews$/,
  );
  await page.getByRole('link', { name: 'Open the conference' }).click();
  await expect(page.getByText('You are a reviewer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ada Okafor' })).toBeVisible();

  // The sign-in link works once. Opening the email's button again still ends well.
  await page.goto(links.accept);
  await expect(
    page.getByRole('heading', { name: `You are a reviewer for ${SYMPOSIUM}` }),
  ).toBeVisible();

  // Somebody else's invitation is refused, and the page says why.
  await page.goto(issued.shared.shared);
  await expect(
    page.getByRole('heading', { name: 'This invitation is for another email address' }),
  ).toBeVisible();
  // The organiser's share link redirects to the canonical invitation URL.
  const token = new URL(issued.shared.shared, page.url()).searchParams.get('reviewerInvite');
  await page.getByRole('button', { name: 'Sign out and use another account' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  const next = new URL(page.url()).searchParams.get('next');
  const destination = new URL(next ?? '', page.url());
  expect(destination.pathname).toBe('/invitation');
  expect(!!token && destination.searchParams.get('invitationToken') === token).toBe(true);
});

test('a shared invitation link asks for an account with the invited address', async ({ page }) => {
  await page.goto(issued.shared.shared);
  await expect(
    page.getByRole('heading', { name: 'Sign in to accept your invitation' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await expect(page.locator('svg[data-illustration="letter"]')).toBeVisible();
  await expect(page.getByText('Use the invited email address to accept.')).toBeVisible();
  await createAccount(page, 'Bela Kovacs', address('shared'));

  // Back on the invitation, which is now accepted. The name is known, so it is not asked for.
  await expect(
    page.getByRole('heading', { name: `You are a reviewer for ${SYMPOSIUM}` }),
  ).toBeVisible();

  // Signing in from the same link later works too.
  await page.goto('/');
  await page.getByRole('button', { name: 'Bela Kovacs' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.goto(issued.shared.shared);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email').fill(address('shared'));
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { name: `You are a reviewer for ${SYMPOSIUM}` }),
  ).toBeVisible();
});

test('an invitation is declined without an account, and its links then say so', async ({
  page,
}) => {
  const links = await emailedInvitationLinks(address('declined'), issuedAt);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(links.decline);
  await expect(page.locator('svg[data-illustration="postbox"]')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Your invitation is still open' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to invitation' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Decline this invitation?' })).toBeVisible();
  await expect(page.getByText(`You were invited to review for ${SYMPOSIUM}`)).toBeVisible();
  await page.getByLabel('Reason (optional)').fill('I am away during the review period.');
  await page.getByRole('button', { name: 'Decline the invitation' }).click();
  await expect(page.getByRole('heading', { name: 'You declined the invitation' })).toBeVisible();

  // The decline link, opened again, has nothing left to ask.
  await page.goto('/');
  await page.goto(links.decline);
  await expect(
    page.getByRole('heading', { name: 'This invitation was already declined' }),
  ).toBeVisible();

  // The email's accept button no longer signs anyone in.
  await page.goto(links.accept);
  await expect(page.getByRole('heading', { name: 'This invitation was declined' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
});

test('someone who signs in without a link answers their invitation on Home', async ({ page }) => {
  await page.goto('/account/create');
  await createAccount(page, 'Chidi Ene', address('home'));
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();

  // Nothing was accepted for them.
  await expect(page.getByRole('heading', { name: 'No conferences yet' })).toBeVisible();
  const waiting = page.locator('section', {
    has: page.getByRole('heading', { name: 'Invitations', exact: true }),
  });
  await expect(waiting.getByText(SYMPOSIUM)).toBeVisible();
  await waiting.getByRole('button', { name: 'Decline' }).click();
  await page.getByRole('button', { name: 'Keep invitation' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await waiting.getByRole('button', { name: 'Accept' }).click();
  await expect(waiting.getByText(`You are now a reviewer for ${SYMPOSIUM}.`)).toBeVisible();

  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await expect(card.getByText('You are a reviewer.')).toBeVisible();
});

test('a link with no invitation in it says so', async ({ page }) => {
  await page.goto('/invitation');
  await expect(
    page.getByRole('heading', { name: "We couldn't find this invitation" }),
  ).toBeVisible();
});

test('an expired invitation offers a way back without accepting', async ({ page }) => {
  await page.goto('/invitation?error=INVITATION_EXPIRED');
  await expect(page.getByRole('heading', { name: 'This invitation has expired' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
});
