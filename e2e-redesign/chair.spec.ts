import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signInWithCode } from './support/people';

/**
 * The chair role (Phase 4, step 4): Overview, Submissions, and the paper page
 * as the people who run reviews see it. The demo symposium is in the middle
 * of reviewing, and these tests only read it.
 */

const demoPassword = process.env.DEMO_PASSWORD;
const SYMPOSIUM = 'Example Symposium on Coastal Data';
let signedIn: Awaited<ReturnType<BrowserContext['storageState']>>;

async function asChair(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  return context.newPage();
}

async function openSymposium(page: Page) {
  await page.goto('/');
  const card = page.locator('section', { has: page.getByRole('heading', { name: SYMPOSIUM }) });
  await card.getByRole('link', { name: 'Open' }).click();
}

test.beforeAll(async ({ browser }) => {
  expect(demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInWithCode(page, 'chair@example.org', demoPassword!);
  signedIn = await context.storageState();
  await context.close();
});

test('a chair lands on Overview: the phases, what needs attention, and review figures', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);

  const phases = page.getByRole('list', { name: "The conference's phases" });
  await expect(phases.getByRole('listitem').filter({ hasText: 'Submission' })).toContainText(
    'Closed',
  );
  await expect(phases.locator('[aria-current="step"]')).toContainText('Review');

  const attention = page.locator('section', {
    has: page.getByRole('heading', { name: 'Needs attention' }),
  });
  await expect(
    attention.getByRole('link', { name: /need reviewers|needs reviewers/ }),
  ).toBeVisible();
  await expect(attention.getByRole('link', { name: /overdue/ })).toBeVisible();

  const figures = page.locator('section', {
    has: page.getByRole('heading', { name: 'Review figures' }),
  });
  await expect(figures.getByText('Papers submitted')).toBeVisible();
  await expect(figures.getByText('Reviews in', { exact: true })).toBeVisible();

  // A chair's menu has the review screens and nothing about money.
  const menu = page.getByRole('navigation', { name: 'Conference' });
  await expect(menu.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(menu.getByRole('link', { name: 'Submissions' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Registration' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Settings' })).toHaveCount(0);
});

test('a chair finds a paper in Submissions and opens its page with the reviewers named', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Submissions' })
    .click();
  await expect(page.getByRole('heading', { name: 'Submissions', level: 1 })).toBeVisible();

  // Drafts are not listed; the five submitted papers are.
  await expect(page.getByRole('button', { name: /^All\s*5$/ })).toBeVisible();
  await expect(page.getByText('Calibrating drifting buoys without a reference')).toHaveCount(0);

  // The queues filter the list.
  await page.getByRole('button', { name: /^Not in review yet\s*1$/ }).click();
  await expect(
    page.getByRole('row', { name: /Sediment plumes seen from low-cost cameras/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Tide-gauge anomaly detection/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^All\s*5$/ }).click();

  // Search by an author's name.
  await page.getByLabel('Search by title, number or author').fill('Idowu');
  await expect(page.getByRole('row', { name: /Mapping mangrove loss/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Sediment plumes/ })).toHaveCount(0);
  await page.getByLabel('Search by title, number or author').fill('');

  // The details open beside the list, with the authors.
  const title = 'Tide-gauge anomaly detection with change-point models';
  await page
    .getByRole('row', { name: new RegExp(title) })
    .getByRole('button', { name: new RegExp(title) })
    .click();
  const panel = page.getByRole('complementary', { name: title });
  await expect(panel.getByText('Nora Varga, Delta University (corresponding)')).toBeVisible();
  await panel.getByRole('link', { name: 'Open the paper page' }).click();

  // The paper page, as the people who run reviews see it.
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  const reviewers = page.locator('section', {
    has: page.getByRole('heading', { name: 'Reviewers' }),
  });
  await expect(reviewers.getByText('2 of the 2 reviewers this paper needs.')).toBeVisible();
  await expect(reviewers.getByText('Rana Lindqvist')).toBeVisible();
  const reviews = page.locator('section', {
    has: page.getByRole('heading', { name: 'Reviews', exact: true }),
  });
  await expect(reviews.getByText('Review by Ravi Banerjee')).toBeVisible();
  await expect(reviews.getByText('Not shared with the authors').first()).toBeVisible();
  // No "next step" card: that is the author's.
  await expect(page.getByRole('region', { name: 'Next step' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Withdraw this paper' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Conference' }).getByRole('link', { name: 'Submissions' }),
  ).toHaveAttribute('aria-current', 'page');
});
