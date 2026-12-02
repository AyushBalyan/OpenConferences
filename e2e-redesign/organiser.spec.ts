import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signInWithCode, stamp } from './support/people';

/**
 * The organiser role (Phase 4, step 5), on the demo symposium. Each test
 * leaves the conference as it found it.
 */

const demoPassword = process.env.DEMO_PASSWORD;
const SYMPOSIUM = 'Example Symposium on Coastal Data';
let signedIn: Awaited<ReturnType<BrowserContext['storageState']>>;

async function asOrganiser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  return context.newPage();
}

async function openMenu(page: Page, item: string) {
  await page.goto('/');
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await card.getByRole('link', { name: 'Open' }).click();
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: item })
    .click();
  await expect(page.getByRole('heading', { name: item, level: 1 })).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  expect(demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInWithCode(page, 'organiser@example.org', demoPassword!);
  signedIn = await context.storageState();
  await context.close();
});

test('an organiser adds a person, changes their roles, and removes them', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'People');
  await page.getByRole('button', { name: 'Members' }).click();

  // Someone who has an account gets the role at once. Pia Lindahl is an author here.
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByLabel('Their email').fill('author3@example.org');
  await page.getByLabel(/^Reviewer\./).check();
  await page.getByRole('button', { name: 'Add them' }).click();
  // A run that stopped half way may have left the role in place.
  await expect(
    page.getByText(/Pia Lindahl is now a reviewer\.|Pia Lindahl already had these roles\./),
  ).toBeVisible();

  await page.getByLabel('Search by name or email').fill('author3@');
  const row = page.getByRole('row', { name: /Pia Lindahl/ });
  await expect(row).toContainText('Reviewer');
  await row.getByRole('button', { name: /Pia Lindahl/ }).click();
  const panel = page.getByRole('complementary', { name: 'Pia Lindahl' });
  await expect(panel.getByText('They are also an author')).toBeVisible();

  // An organiser cannot make another organiser.
  await expect(panel.getByLabel('Organiser')).toBeDisabled();

  // A role that needs sign-in codes warns first.
  await panel.getByLabel('Chair').click();
  const warning = page.getByRole('dialog', { name: 'Make Pia Lindahl a chair?' });
  await expect(warning.getByText(/sign in with a code we email them/)).toBeVisible();
  await warning.getByRole('button', { name: 'Give the role' }).click();
  await expect(page.getByText('Pia Lindahl is now a chair.')).toBeVisible();
  await expect(row).toContainText('Chair');

  // Taking a role away needs no warning.
  await panel.getByLabel('Chair').click();
  await expect(page.getByText('Pia Lindahl is no longer a chair.')).toBeVisible();

  // Removing takes the remaining role; they stay as an author of their paper.
  await panel.getByRole('button', { name: 'Remove from conference' }).click();
  const confirm = page.getByRole('dialog', { name: 'Remove Pia Lindahl from the conference?' });
  await confirm.getByRole('button', { name: 'Remove from conference' }).click();
  await expect(page.getByText(/Pia Lindahl no longer helps run the conference/)).toBeVisible();
  await expect(row).not.toContainText('Reviewer');
  await expect(row).toContainText('Author');
});

test('an organiser adds someone who has no account, and they are invited', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'People');
  await page.getByRole('button', { name: 'Members' }).click();

  const email = `e2e-member-${stamp()}@example.org`;
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByLabel('Their email').fill(email);
  await page.getByLabel('Their name (optional)').fill('Dr Tove Halvorsen');
  await page.getByLabel(/^Chair\./).check();
  await expect(page.getByText(/This person will be asked to switch that on/)).toBeVisible();
  await page.getByRole('button', { name: 'Add them' }).click();
  await expect(
    page.getByText(`${email} has no account yet, so we emailed them an invitation.`),
  ).toBeVisible();

  // They are listed as invited, with the role they will get.
  await page.getByLabel('Search by name or email').fill(email);
  const row = page.getByRole('row', { name: /Dr Tove Halvorsen/ });
  await expect(row).toContainText('Chair');
  await expect(row).toContainText('Invited, not answered yet');

  // The invitation can be withdrawn like any other.
  await page.getByRole('button', { name: 'Reviewer invitations' }).click();
  await page.getByLabel('Search by name, email or research field').fill(email);
  await page
    .getByRole('row', { name: /Dr Tove Halvorsen/ })
    .getByRole('button', { name: /Dr Tove Halvorsen/ })
    .click();
  await page
    .getByRole('complementary', { name: 'Dr Tove Halvorsen' })
    .getByRole('button', { name: 'Withdraw' })
    .click();
  await page
    .getByRole('dialog', { name: /Withdraw the invitation/ })
    .getByRole('button', { name: 'Withdraw the invitation' })
    .click();
  await expect(page.getByText(`The invitation to ${email} is withdrawn.`)).toBeVisible();
});
