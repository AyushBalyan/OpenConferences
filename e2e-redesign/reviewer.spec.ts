import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PDF, createAccount, signInWithCode, stamp } from './support/people';

/**
 * The reviewer role (Phase 4, step 3): My reviews with what is due, declining
 * a paper with a reason, and the review form with its autosave.
 */

const submitLink = process.env.E2E_SUBMIT_LINK;
const demoPassword = process.env.DEMO_PASSWORD;
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3101/api/v1';

const run = stamp();
const secret = () => `e2e-${run}-${Math.random().toString(36).slice(2)}`;
const author = {
  name: 'Ilse Brandt',
  email: `e2e-rv-author-${run}@example.org`,
  password: secret(),
};
const reviewer = {
  name: 'Tomas Reyes',
  email: `e2e-rv-reviewer-${run}@example.org`,
  password: secret(),
};
const titles = { decline: `Decline me ${run}`, review: `Review me ${run}` };
let conferenceId = '';
let signedIn: Awaited<ReturnType<BrowserContext['storageState']>>;

async function submitPaper(page: Page, title: string): Promise<string> {
  await expect(page.getByRole('heading', { name: 'Submit a paper' })).toBeVisible();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Abstract').fill('An abstract about river sensors, written by a test.');
  await expect(page.getByText('Draft saved')).toBeVisible();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'paper.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByText('Uploaded and checked. Ready to submit.')).toBeVisible({
    timeout: 90_000,
  });
  await page.getByRole('button', { name: 'Submit paper' }).click();
  await expect(page.getByRole('heading', { name: 'Your paper is in' })).toBeVisible();
  const match = new URL(page.url()).pathname.match(
    /^\/c\/([0-9a-f-]{36})\/papers\/([0-9a-f-]{36})/,
  );
  expect(match, page.url()).toBeTruthy();
  conferenceId = match![1]!;
  return match![2]!;
}

/** Calls the API as whoever is signed in on the page. */
async function call(page: Page, method: 'GET' | 'POST', path: string, body?: unknown) {
  return page.evaluate(
    async ({ url, method, body }) => {
      const response = await fetch(url, {
        method,
        credentials: 'include',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    },
    { url: `${apiUrl}${path}`, method, body },
  );
}

async function prepare(browser: Browser) {
  // An author submits two papers.
  const theirs = await browser.newContext();
  const authorPage = await theirs.newPage();
  await authorPage.goto(new URL(submitLink!).pathname);
  await authorPage.getByRole('link', { name: 'Create an account to submit' }).click();
  await createAccount(authorPage, author, 'Confirm and start my submission');
  const declineId = await submitPaper(authorPage, titles.decline);
  await authorPage.goto(`/c/${conferenceId}/submit`);
  const reviewId = await submitPaper(authorPage, titles.review);
  await theirs.close();

  // The organiser invites a reviewer with a link to share.
  const running = await browser.newContext();
  const organiser = await running.newPage();
  await signInWithCode(organiser, 'organiser@example.org', demoPassword!);
  const invited = await call(
    organiser,
    'POST',
    `/conferences/${conferenceId}/reviewer-invitations`,
    {
      email: reviewer.email,
      delivery: 'LINK_ONLY',
    },
  );
  expect(invited.status, JSON.stringify(invited.body)).toBe(201);
  const link = new URL(invited.body.invitationUrl as string);

  // The reviewer joins from the link.
  const mine = await browser.newContext();
  const page = await mine.newPage();
  await page.goto(`${link.pathname}${link.search}`);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await createAccount(page, reviewer);
  await expect(page.getByRole('heading', { name: /^You are a reviewer for / })).toBeVisible();
  const me = await call(page, 'GET', '/auth/me');
  signedIn = await mine.storageState();
  await mine.close();

  // The organiser gives them both papers.
  for (const paperId of [declineId, reviewId]) {
    const assigned = await call(
      organiser,
      'POST',
      `/conferences/${conferenceId}/papers/${paperId}/assignments`,
      { reviewerUserId: me.body.id },
    );
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(201);
  }
  await running.close();
}

async function asReviewer(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  return context.newPage();
}

const row = (page: Page, title: string) => page.getByRole('row', { name: new RegExp(title) });

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  expect(submitLink && demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
  await prepare(browser);
});

test('a reviewer sees what is due, reads what a paper is about, and declines it with a reason', async ({
  browser,
}) => {
  const page = await asReviewer(browser);
  await page.goto('/');
  await expect(page.getByText('2 reviews to do', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My reviews', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^To do\s*2\b/ })).toBeVisible();
  await expect(row(page, titles.review).getByText('Not started')).toBeVisible();

  // The details open beside the list: the abstract, never the authors.
  await row(page, titles.decline)
    .getByRole('button', { name: new RegExp(titles.decline) })
    .click();
  const panel = page.getByRole('complementary', { name: titles.decline });
  await expect(panel.getByText('An abstract about river sensors')).toBeVisible();
  await expect(page.getByText(author.name)).toHaveCount(0);

  // Declining asks for a reason, and the paper then leaves the list.
  await panel.getByRole('button', { name: 'Decline this paper' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Keep the paper' }).click();
  await panel.getByRole('button', { name: 'Decline this paper' }).click();
  const confirm = dialog.getByRole('button', { name: 'Decline the paper' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Why can you not review it?').fill('It is outside my field.');
  await confirm.click();
  await expect(page.getByText(`You declined “${titles.decline}”.`)).toBeVisible();
  await expect(row(page, titles.decline)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^To do\s*1\b/ })).toBeVisible();
});

test('a reviewer writes a review that saves itself, sends it, and changes it afterwards', async ({
  browser,
}) => {
  const page = await asReviewer(browser);
  await page.goto(`/c/${conferenceId}/my-reviews`);
  await row(page, titles.review).getByRole('link', { name: 'Start review' }).click();
  await expect(page.getByRole('heading', { name: titles.review, level: 1 })).toBeVisible();
  await expect(page.getByText('An abstract about river sensors')).toBeVisible();

  // The form says what is missing, and cannot be sent until it is filled in.
  const send = page.getByRole('button', { name: 'Send the review' });
  const progress = page.getByRole('navigation', { name: 'Review progress' });
  await expect(progress.getByText('0 / 2')).toBeVisible();
  await expect(page.getByText('Before you can send it')).toBeVisible();
  await expect(page.getByText('Score for Originality is required')).toBeVisible();
  await expect(send).toBeDisabled();

  for (const criterion of ['Originality', 'Clarity', 'Significance'])
    await page.getByRole('group', { name: criterion }).getByLabel('4', { exact: true }).check();
  await page.getByLabel('Your recommendation').selectOption('WEAK_ACCEPT');
  await page.getByLabel('For the authors').fill('Sound method. Please add units to every axis.');
  await page.getByLabel('For the people deciding (optional)').fill('No concerns.');
  await expect(page.getByText('Draft saved')).toBeVisible();
  await expect(progress.getByText('2 / 2')).toBeVisible();
  await expect(page.getByText('Everything needed is filled in.')).toBeVisible();

  // What was typed is still there after leaving and coming back.
  await page.reload();
  await expect(page.getByLabel('For the authors')).toHaveValue(
    'Sound method. Please add units to every axis.',
  );
  await expect(
    page.getByRole('group', { name: 'Clarity' }).getByLabel('4', { exact: true }),
  ).toBeChecked();
  await expect(page.getByLabel('Your recommendation')).toHaveValue('WEAK_ACCEPT');

  await send.click();
  await expect(page.getByText('Your review is sent. Thank you.')).toBeVisible();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();

  // A change after sending is kept privately until it is sent again.
  const again = page.getByRole('button', { name: 'Send the changes' });
  await expect(again).toBeDisabled();
  await page.context().setOffline(true);
  await page.getByLabel('For the authors').fill('Sound method. Units are needed on every axis.');
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(again).toBeHidden();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Back to my reviews' }).click();
  await expect(page.getByLabel('For the authors')).toHaveValue(
    'Sound method. Units are needed on every axis.',
  );
  await page.context().setOffline(false);
  await expect(page.getByText('Changes saved, not sent')).toBeVisible();
  await again.click();
  await expect(page.getByText('Your changes are sent.')).toBeVisible();

  await page.route(
    '**/assignments/*/review',
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), canEdit: false } });
    },
    { times: 1 },
  );
  await page.reload();
  await expect(page.getByText('Read-only review')).toBeVisible();
  await expect(page.getByLabel('For the authors')).toHaveJSProperty('readOnly', true);
  await expect(again).toHaveCount(0);

  // With nothing left to do, the list opens on what was sent.
  await page.getByRole('link', { name: 'Back to my reviews' }).click();
  await expect(row(page, titles.review).getByText('Submitted')).toBeVisible();
  await page.getByRole('button', { name: /^To do\s*0\b/ }).click();
  await expect(page.getByRole('heading', { name: 'Nothing left to review' })).toBeVisible();
});
