import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PDF, createAccount, signInWithCode, stamp } from './support/people';

/**
 * Decisions (Phase 4, step 4): outcomes are drafted, recorded together or one
 * at a time without emailing anyone, and sent to the authors as a separate
 * step. The papers are made for this run in the open test conference.
 */

const submitLink = process.env.E2E_SUBMIT_LINK;
const demoPassword = process.env.DEMO_PASSWORD;
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3101/api/v1';

const run = stamp();
const secret = () => `e2e-${run}-${Math.random().toString(36).slice(2)}`;
const author = {
  name: 'Odile Marchetti',
  email: `e2e-dc-author-${run}@example.org`,
  password: secret(),
};
const reviewer = {
  name: 'Bram Okonkwo',
  email: `e2e-dc-reviewer-${run}@example.org`,
  password: secret(),
};
const titles = {
  first: `Decide me first ${run}`,
  second: `Decide me second ${run}`,
  alone: `Decide me alone ${run}`,
};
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

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  test.setTimeout(300_000);
  expect(submitLink && demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();

  // An author submits three papers.
  const theirs = await browser.newContext();
  const authorPage = await theirs.newPage();
  await authorPage.goto(new URL(submitLink!).pathname);
  await authorPage.getByRole('link', { name: 'Create an account to submit' }).click();
  await createAccount(authorPage, author, 'Confirm and start my submission');
  const paperIds: string[] = [];
  for (const [index, title] of Object.values(titles).entries()) {
    if (index > 0) await authorPage.goto(`/c/${conferenceId}/submit`);
    paperIds.push(await submitPaper(authorPage, title));
  }
  await theirs.close();

  // The organiser invites a reviewer, who joins, and gives them the papers.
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
  const joining = await browser.newContext();
  const page = await joining.newPage();
  await page.goto(`${link.pathname}${link.search}`);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await createAccount(page, reviewer);
  await expect(page.getByRole('heading', { name: /^You are a reviewer for / })).toBeVisible();
  const me = await call(page, 'GET', '/auth/me');
  await joining.close();
  for (const paperId of paperIds) {
    const assigned = await call(
      organiser,
      'POST',
      `/conferences/${conferenceId}/papers/${paperId}/assignments`,
      { reviewerUserId: me.body.id },
    );
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(201);
  }
  signedIn = await running.storageState();
  await running.close();
});

async function openDecisions(browser: Browser, view = ''): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  const page = await context.newPage();
  await page.goto(`/c/${conferenceId}/decisions${view}`);
  await expect(page.getByRole('heading', { name: 'Decisions', level: 1 })).toBeVisible();
  await page.getByLabel('Search by title or number').fill(run);
  return page;
}

/** A sheet covers the page, so it is closed before anything behind it is pressed. */
async function closeSheet(page: Page) {
  const close = page.getByRole('button', { name: 'Close details' });
  const scrim = page.locator('[data-scrim]');
  // After a decision is recorded the next paper's sheet opens by itself, so
  // this waits until no sheet is open and none has come back.
  await expect(async () => {
    if (await close.isVisible()) await close.click({ timeout: 2000 });
    await expect(scrim).toHaveCount(0, { timeout: 1000 });
    await page.waitForTimeout(400);
    await expect(scrim).toHaveCount(0, { timeout: 100 });
  }).toPass();
}

async function open(page: Page, title: string) {
  await closeSheet(page);
  await page
    .getByRole('row', { name: new RegExp(title) })
    .getByRole('button', { name: new RegExp(title) })
    .click();
  return page.getByRole('complementary', { name: title });
}

test('outcomes are drafted, kept across a reload, and recorded together without any email', async ({
  browser,
}) => {
  const page = await openDecisions(browser);
  await expect(page.getByRole('row', { name: new RegExp(run) })).toHaveCount(3);

  // The paper has no review in yet, which is said but does not stop a decision.
  let panel = await open(page, titles.first);
  await expect(panel.getByText('You can still decide on what is there.')).toBeVisible();
  await panel.getByRole('radio', { name: 'Accept', exact: true }).click();
  await expect(panel.getByText('The paper goes on to its final version.')).toBeVisible();
  await panel.getByLabel('Message to the authors (optional)').fill('A clear contribution.');
  await expect(panel.getByText('Draft kept in this browser tab.')).toBeVisible();

  panel = await open(page, titles.second);
  await panel.getByRole('radio', { name: 'Reject', exact: true }).click();

  // Drafts survive a reload.
  await page.reload();
  await page.getByLabel('Search by title or number').fill(run);
  await expect(page.getByRole('row', { name: new RegExp(titles.first) })).toContainText(
    'Accept, draft',
  );
  await expect(page.getByRole('row', { name: new RegExp(titles.second) })).toContainText(
    'Reject, draft',
  );

  // Drafts remain distinct from recorded decisions and filter within the search.
  await closeSheet(page);
  const drafts = page.getByRole('button', { name: /Kept in this tab/ });
  await drafts.click();
  await expect(page.getByRole('row', { name: new RegExp(run) })).toHaveCount(2);
  await drafts.click();
  await expect(page.getByRole('row', { name: new RegExp(run) })).toHaveCount(3);

  // Both are recorded with one confirmation.
  const bar = page.getByRole('status').filter({ hasText: 'drafted outcome' });
  await bar.getByRole('button', { name: 'Review and record all' }).click();
  const confirm = page.getByRole('dialog', { name: 'Record these decisions?' });
  await expect(confirm.getByText(new RegExp(titles.first))).toBeVisible();
  await confirm.getByRole('button', { name: /^Record \d+ decisions$/ }).click();
  await expect(page.getByText(/decisions recorded\. No email has been sent/)).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(titles.first) })).toHaveCount(0);
  await expect(page.getByRole('row', { name: new RegExp(titles.alone) })).toBeVisible();
});

test('one decision is recorded, its message edited, and then sent to the author', async ({
  browser,
}) => {
  const page = await openDecisions(browser);
  const panel = await open(page, titles.alone);
  await panel.getByRole('radio', { name: 'Minor revision', exact: true }).click();
  await panel.getByRole('button', { name: 'Record Minor revision' }).click();
  const record = page.getByRole('dialog', { name: 'Record this decision?' });
  await expect(record.getByText('No message to the authors.')).toBeVisible();
  await record.getByRole('button', { name: 'Record Minor revision' }).click();
  await expect(
    page.getByText(/Minor revision recorded for .* No email has been sent/),
  ).toBeVisible();

  // Recorded: not sent yet, and the message can still be written.
  await closeSheet(page);
  await page.getByRole('button', { name: /^Recorded/ }).click();
  await expect(page).toHaveURL(/view=recorded/);
  await page.getByLabel('Search by title or number').fill(titles.alone);
  await expect(page.getByRole('row', { name: new RegExp(titles.alone) })).toContainText('Not sent');
  const details = await open(page, titles.alone);
  await details.getByRole('button', { name: 'Add a message' }).click();
  await details.getByLabel('Message to the authors').fill('Please tighten section 3.');
  await details.getByRole('button', { name: 'Save message' }).click();
  await expect(page.getByText('The message to the authors is saved.')).toBeVisible();
  await expect(details.getByText('Please tighten section 3.')).toBeVisible();

  // Sending names the person it goes to, and asks first.
  await details.getByRole('button', { name: 'Send to the authors' }).click();
  const send = page.getByRole('dialog', { name: 'Send this decision?' });
  await expect(send.getByText(new RegExp(author.email))).toBeVisible();
  await send.getByRole('button', { name: 'Send the decision' }).click();
  await expect(page.getByText(/The decision email for .* is on its way/)).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(titles.alone) })).toContainText(
    /Queued|Sent/,
  );
  await expect(details.getByText('so it can no longer be changed')).toBeVisible();
  await expect(details.getByRole('button', { name: 'Send to the authors' })).toHaveCount(0);
});
