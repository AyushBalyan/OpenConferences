import { expect, test, type Page } from '@playwright/test';
import { emailedCode, emailedResetLink } from './support/emails';

/**
 * Sign-in and account (Phase 4, step 1): the code step at sign-in, Profile and
 * security, a forgotten password, Updates, and the two legal pages.
 */

const demoPassword = process.env.DEMO_PASSWORD;
const SYMPOSIUM = 'Example Symposium on Coastal Data';

test.beforeAll(() => {
  expect(demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
});

function invented() {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    email: `e2e-account-${stamp}@example.org`,
    password: `e2e-${stamp}-${Math.random().toString(36).slice(2)}`,
  };
}

/** Creates an account from the sign-up page and lands on Home. */
async function createAccount(page: Page, name: string, email: string, password: string) {
  const started = new Date(Date.now() - 2000);
  await page.goto('/account/create');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByLabel('Affiliation').fill('Delta University');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.email_verify', email, started));
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
}

async function openProfile(page: Page, name: string) {
  await page.getByRole('button', { name }).click();
  await page.getByRole('link', { name: 'Profile and security' }).click();
  await expect(page.getByRole('heading', { name: 'Profile and security' })).toBeVisible();
}

test('someone edits their profile, changes their password and switches sign-in codes on', async ({
  page,
}) => {
  const { email, password } = invented();
  const newPassword = `${password}-new`;
  await createAccount(page, 'Imre Halasz', email, password);
  await openProfile(page, 'Imre Halasz');

  // Details.
  const details = page.locator('section', {
    has: page.getByRole('heading', { name: 'Your details' }),
  });
  await expect(details.getByRole('button', { name: 'Save details' })).toBeDisabled();
  await details.getByLabel('Your name').fill('Imre Halász');
  await details.getByLabel('Affiliation').fill('Harbour Institute');
  await details.getByRole('button', { name: 'Save details' }).click();
  await expect(details.getByText('Your details are saved.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Imre Halász' })).toBeVisible();

  // Research fields save as they are added.
  const fields = page.locator('section', {
    has: page.getByRole('heading', { name: 'Research fields' }),
  });
  await fields.getByLabel('What you work on').fill('sediment transport');
  await fields.getByLabel('What you work on').press('Enter');
  await expect(fields.getByText('Your research fields are saved.')).toBeVisible();

  // Password: the wrong current one is refused, the right one is accepted.
  const passwordCard = page.locator('section', {
    has: page.getByRole('heading', { name: 'Password', exact: true }),
  });
  await passwordCard.getByLabel('Current password').fill('not-the-password');
  await passwordCard.getByLabel('New password').fill(newPassword);
  await passwordCard.getByRole('button', { name: 'Change password' }).click();
  await expect(passwordCard.getByText('Your current password is not right.')).toBeVisible();
  await passwordCard.getByLabel('Current password').fill(password);
  await passwordCard.getByRole('button', { name: 'Change password' }).click();
  await expect(passwordCard.getByText('Your password is saved.')).toBeVisible();

  await page.getByRole('link', { name: /View sessions/ }).click();
  await expect(page).toHaveURL(/#sessions$/);
  // One device, so there is nobody else to sign out.
  const devices = page.locator('section', {
    has: page.getByRole('heading', { name: 'Where you are signed in' }),
  });
  await expect(devices.getByText(/^Started /)).toBeVisible();
  await expect(devices.getByText('You are signed in on this device only.')).toBeVisible();
  await expect(devices.getByRole('button', { name: 'Sign out everywhere else' })).toBeDisabled();

  // Sign-in codes: off to start with, switched on with the password and an emailed code.
  const codes = page.locator('section', {
    has: page.getByRole('heading', { name: 'Sign-in codes' }),
  });
  await expect(codes.getByText('Off', { exact: true })).toBeVisible();
  await codes.getByRole('button', { name: 'Switch sign-in codes on' }).click();
  let asked = new Date(Date.now() - 2000);
  await codes.getByLabel('Your password, to confirm it is you').fill(newPassword);
  await codes.getByRole('button', { name: 'Email me a code' }).click();
  await codes
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.mfa_otp', email, asked));
  await codes.getByRole('button', { name: 'Switch on' }).click();
  await expect(codes.getByText('Sign-in codes are on.')).toBeVisible();
  await expect(codes.getByText('On', { exact: true })).toBeVisible();

  // The saved details are still there after a reload.
  await page.reload();
  await expect(details.getByLabel('Affiliation')).toHaveValue('Harbour Institute');
  await expect(fields.getByRole('button', { name: 'Remove sediment transport' })).toBeVisible();

  // Signing in again now asks for an emailed code.
  await page.getByRole('button', { name: 'Imre Halász' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  asked = new Date(Date.now() - 2000);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(newPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.mfa_otp', email, asked));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();

  // Codes can be switched off again by someone whose role does not need them.
  await openProfile(page, 'Imre Halász');
  await codes.getByRole('button', { name: 'Switch sign-in codes off' }).click();
  await codes.getByLabel('Your password, to confirm it is you').fill(newPassword);
  await codes.getByRole('button', { name: 'Switch off' }).click();
  await expect(codes.getByText('Sign-in codes are off.')).toBeVisible();
});

test('someone who forgot their password chooses a new one from the emailed link', async ({
  page,
}) => {
  const { email, password } = invented();
  const newPassword = `${password}-reset`;
  await createAccount(page, 'Petra Lind', email, password);
  await page.getByRole('button', { name: 'Petra Lind' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.goto('/account/sign-in?next=%2Faccount');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  const asked = new Date(Date.now() - 2000);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  // The link in the email uses the address today's emails use; the app forwards it.
  const resetLink = await emailedResetLink(email, asked);
  await page.goto(resetLink);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: 'Save the new password' }).click();
  await expect(page.locator('form').getByRole('alert')).toContainText('8 and 128');
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Save the new password' }).click();
  await expect(page.getByText('Your password is changed.')).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That email and password do not match.')).toBeVisible();
  await page.getByLabel('Password').fill(newPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Profile and security' })).toBeVisible();

  await page.goto(resetLink);
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Save the new password' }).click();
  await expect(page.getByRole('heading', { name: 'This link has expired' })).toBeVisible();
  await page.getByRole('link', { name: 'Ask for a new link' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
});

test('a reset link that is not complete says so', async ({ page }) => {
  await page.goto('/account/reset-password');
  await expect(page.getByRole('heading', { name: 'This link is not complete' })).toBeVisible();
  await page.getByRole('link', { name: 'Ask for a new link' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.getByRole('link', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('an author opens Updates from the bell', async ({ page }) => {
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill('author1@example.org');
  await page.getByLabel('Password').fill(demoPassword!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await card.getByRole('link', { name: 'Open' }).click();
  await page.getByTitle('Updates', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Updates', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reviews of my papers' })).toBeVisible();
  // An author has one kind of update, so there are no tabs to choose between.
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('a chair signs in with an emailed code, sees conference activity, and cannot switch codes off', async ({
  page,
}) => {
  const asked = new Date(Date.now() - 2000);
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill('chair@example.org');
  await page.getByLabel('Password').fill(demoPassword!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.mfa_otp', 'chair@example.org', asked));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();

  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await card.getByRole('link', { name: 'Open' }).click();
  await page.getByTitle('Updates', { exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Conference activity' })).toBeVisible();
  await page.getByRole('tab', { name: 'Reviewer invitations' }).click();
  await expect(page.getByRole('heading', { name: 'Reviewer invitations' })).toBeVisible();

  await page.goto('/account');
  const codes = page.locator('section', {
    has: page.getByRole('heading', { name: 'Sign-in codes' }),
  });
  await expect(codes.getByText('On', { exact: true })).toBeVisible();
  await expect(codes.getByText('you cannot switch them off')).toBeVisible();
  await expect(codes.getByRole('button', { name: /Switch sign-in codes/ })).toHaveCount(0);
});

test('Privacy and Terms can be read without signing in', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy policy', level: 1 })).toBeVisible();
  await page.getByRole('contentinfo').getByRole('link', { name: 'Terms' }).click();
  await expect(page.getByRole('heading', { name: 'Terms of use', level: 1 })).toBeVisible();
});

test('verified accounts recover without reusing the code', async ({ page }) => {
  const { email, password } = invented();
  const started = new Date(Date.now() - 2000);
  await page.goto('/account/create?next=%2Faccount');
  await page.getByLabel('Your name').fill('Test Author');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByLabel('Affiliation').fill('   ');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter your affiliation.')).toBeVisible();
  await page.getByLabel('Affiliation').fill('River Institute');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible();
  await page.route('**/auth/sign-in/email', (route) =>
    route.fulfill({ status: 401, json: { message: 'Invalid password' } }),
  );
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.email_verify', email, started));
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  await expect(page.getByLabel('Code', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toHaveAttribute(
    'href',
    '/account/sign-in?next=%2Faccount',
  );
});
