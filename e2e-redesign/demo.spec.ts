import { expect, test, type Page } from '@playwright/test';

/**
 * The demo conference (pnpm redesign:seed:demo): one invented conference in
 * the middle of reviewing, with an invented person for each role.
 */

const password = process.env.DEMO_PASSWORD;
const SYMPOSIUM = 'Example Symposium on Coastal Data';

async function signIn(page: Page, email: string) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
}

test.beforeAll(() => {
  expect(password, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
});

test('an author sees the demo conference and their papers on Home', async ({ page }) => {
  await signIn(page, 'author1@example.org');
  await expect(page.getByText('Signed in as author1@example.org')).toBeVisible();
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await expect(card.getByText('You are an author.')).toBeVisible();
  await expect(card.getByText('2 papers', { exact: true })).toBeVisible();

  await card.getByRole('link', { name: 'Open' }).click();
  await expect(page.getByText(SYMPOSIUM, { exact: true })).toBeVisible();
  // Their papers are listed. Submissions have closed, so the menu does not offer to submit.
  const menu = page.getByRole('navigation', { name: 'Conference' });
  await expect(menu.getByRole('link', { name: 'My papers' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Submit a paper' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'My papers', level: 1 })).toBeVisible();
});

test('a reviewer sees how many reviews they have to do', async ({ page }) => {
  await signIn(page, 'reviewer2@example.org');
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await expect(card.getByText('You are a reviewer.')).toBeVisible();
  await expect(card.getByText('2 reviews to do', { exact: true })).toBeVisible();
});

test('someone with two roles is told both', async ({ page }) => {
  await signIn(page, 'reviewer4@example.org');
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await expect(card.getByText('You are a reviewer and an author.')).toBeVisible();
  await expect(card.getByText('1 paper', { exact: true })).toBeVisible();
});
