import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PDF, createAccount, signIn, signInWithCode, stamp } from './support/people';

/**
 * The author role (Phase 4, step 2): My papers, and the paper page through a
 * revision, an acceptance with its final version, a withdrawal, and a response
 * to the reviews.
 */

const submitLink = process.env.E2E_SUBMIT_LINK;
const demoPassword = process.env.DEMO_PASSWORD;
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3101/api/v1';
const WORKSHOP = 'Example Workshop on River Data';

const run = stamp();
const author = {
  name: 'Mara Holt',
  email: `e2e-papers-${run}@example.org`,
  password: `e2e-${run}-${Math.random().toString(36).slice(2)}`,
};
const titles = {
  revise: `Revise me ${run}`,
  accept: `Accept me ${run}`,
  withdraw: `Withdraw me ${run}`,
};
const papers: Record<keyof typeof titles, string> = { revise: '', accept: '', withdraw: '' };
let conferenceId = '';
let signedIn: Awaited<ReturnType<BrowserContext['storageState']>>;

/** Fills the open submission form and submits; returns the new paper's id. */
async function submitPaper(page: Page, title: string): Promise<string> {
  await expect(page.getByRole('heading', { name: 'Submit a paper' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Abstract').fill('An abstract written by a test.');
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

/** The organiser decides a paper, and the authors are told at once. */
async function decide(page: Page, paperId: string, outcome: string, rationale: string) {
  const answer = await page.evaluate(
    async ({ paperUrl, body }) => {
      // The decision names the version of the paper it was made on.
      const paper = (await (await fetch(paperUrl, { credentials: 'include' })).json()) as {
        version: number;
      };
      const response = await fetch(`${paperUrl}/decision`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, version: paper.version }),
      });
      return { status: response.status, text: await response.text() };
    },
    {
      paperUrl: `${apiUrl}/conferences/${conferenceId}/papers/${paperId}`,
      body: { outcome, rationale },
    },
  );
  expect(answer.status, answer.text).toBe(201);
}

async function prepare(browser: Browser) {
  // A new author submits three papers.
  const mine = await browser.newContext();
  const page = await mine.newPage();
  await page.goto(new URL(submitLink!).pathname);
  await page.getByRole('link', { name: 'Create an account to submit' }).click();
  await createAccount(page, author, 'Confirm and start my submission');
  for (const key of ['revise', 'accept', 'withdraw'] as const) {
    if (key !== 'revise') await page.goto(`/c/${conferenceId}/submit`);
    papers[key] = await submitPaper(page, titles[key]);
  }
  signedIn = await mine.storageState();
  await mine.close();

  // The organiser asks for a revision of one and accepts another.
  const theirs = await browser.newContext();
  const organiser = await theirs.newPage();
  await signInWithCode(organiser, 'organiser@example.org', demoPassword!);
  await decide(organiser, papers.revise, 'MINOR_REVISION', 'Please add the seasonal baseline.');
  await decide(organiser, papers.accept, 'ACCEPT', 'Both reviewers recommend acceptance.');
  await theirs.close();
}

async function asAuthor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  return context.newPage();
}

const section = (page: Page, name: string) =>
  page.locator('section', { has: page.getByRole('heading', { name, exact: true }) });
const nextStep = (page: Page) => page.getByRole('region', { name: 'Next step' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  expect(submitLink && demoPassword, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
  await prepare(browser);
});

test('My papers lists what the author submitted, and Home opens it', async ({ browser }) => {
  const page = await asAuthor(browser);
  await page.goto('/');
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My papers', level: 1 })).toBeVisible();

  const row = (title: string) => page.getByRole('row', { name: new RegExp(title) });
  await expect(row(titles.revise).getByText('In review')).toBeVisible();
  await expect(row(titles.accept).getByText('Decided')).toBeVisible();
  await expect(row(titles.withdraw).getByText('Submitted', { exact: true })).toBeVisible();

  const search = page.getByLabel('Search by title, number or status');
  await search.fill(titles.revise);
  await expect(row(titles.accept)).toHaveCount(0);
  await expect(row(titles.revise).getByRole('link', { name: 'Receipt' })).toHaveAttribute(
    'href',
    /\/submitted$/,
  );
  await search.clear();
  await expect(row(titles.accept)).toBeVisible();

  // A draft is continued or deleted from here.
  await page.getByRole('link', { name: 'Submit a paper' }).first().click();
  await page.getByLabel('Title', { exact: true }).fill(`Draft ${run}`);
  await page.getByLabel('Abstract').fill('Not finished.');
  await expect(page.getByText('Draft saved')).toBeVisible();
  await page.goto(`/c/${conferenceId}/papers`);
  await expect(row(`Draft ${run}`).getByRole('link', { name: 'Continue' })).toBeVisible();
  await row(`Draft ${run}`).getByRole('button', { name: 'Delete draft' }).click();
  await page.getByRole('button', { name: 'Delete the draft' }).click();
  await expect(page.getByText(`Draft ${run}`)).toHaveCount(0);
});

test('an author asked to revise writes a note that is kept, and uploads the revised paper', async ({
  browser,
}) => {
  const page = await asAuthor(browser);
  await page.goto(`/c/${conferenceId}/papers/${papers.revise}#follow-up`);
  await expect(page.locator('#revision')).toBeFocused();
  await expect(page.getByRole('heading', { name: titles.revise })).toBeVisible();

  await expect(nextStep(page).getByText('Upload your revised paper')).toBeVisible();
  const links = page.getByRole('navigation', { name: 'Paper sections' });
  await expect(links.getByRole('link').first()).toHaveText('Your revision');
  await links.getByRole('link', { name: 'Decision' }).click();
  await expect(page.locator('#decision')).toBeFocused();
  await page.reload();
  await expect(page.locator('#decision')).toBeFocused();
  await nextStep(page).getByRole('button', { name: 'Go to your revision' }).click();
  await expect(page.locator('#revision')).toBeFocused();
  const decision = section(page, 'Decision');
  await expect(decision.getByText('Minor revision')).toBeVisible();
  await expect(decision.getByText('Please add the seasonal baseline.')).toBeVisible();

  // The note is saved as it is typed and is still there after leaving.
  const revision = section(page, 'Your revision');
  await page.route('**/revision-note', (route) => route.abort(), { times: 1 });
  await revision.getByLabel('What changed').fill('We added the seasonal baseline in section 4.');
  await revision.getByRole('button', { name: 'Retry save' }).click();
  await expect(revision.getByText('Saved. You can leave and come back.')).toBeVisible();
  await page.reload();
  await expect(revision.getByLabel('What changed')).toHaveValue(
    'We added the seasonal baseline in section 4.',
  );

  // The paper goes with the note, and is then back with the reviewers.
  const send = revision.getByRole('button', { name: 'Send the revised paper' });
  await expect(send).toBeDisabled();
  await revision
    .locator('input[type="file"]')
    .setInputFiles({ name: 'revised.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.route('**/versions/initiate', (route) => route.abort(), { times: 1 });
  await send.click();
  await expect(revision.getByLabel('What changed')).toHaveValue(
    'We added the seasonal baseline in section 4.',
  );
  await revision.getByRole('button', { name: 'Retry upload' }).click();
  await expect(revision.getByText('You sent your revised paper on')).toBeVisible({
    timeout: 90_000,
  });
  const history = page.getByRole('complementary').filter({ hasText: 'Paper versions' });
  await expect(history.getByRole('button', { name: /PDF Submission/ })).toBeVisible();
  await expect(history.getByRole('button', { name: /PDF Revision/ })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await expect(revision.getByText('We added the seasonal baseline in section 4.')).toBeVisible();
  await expect(nextStep(page).getByText('Nothing for you to do right now')).toBeVisible();
});

test('an accepted author registers, pays, and uploads the final version', async ({ browser }) => {
  const page = await asAuthor(browser);
  // A link that names a section lands on it.
  await page.goto(`/c/${conferenceId}/papers/${papers.accept}#registration`);
  await expect(section(page, 'Decision').getByText('Accepted', { exact: true })).toBeVisible();
  await expect(nextStep(page).getByText('Register and pay')).toBeVisible();

  // Billing details first. The author's name is offered; the rest is asked for.
  const registration = section(page, 'Registration');
  const save = registration.getByRole('button', { name: 'Save and continue' });
  await expect(registration.getByLabel('Name on the invoice')).toHaveValue(author.name);
  await expect(save).toBeDisabled();
  await registration.getByLabel('Affiliation').fill('Harbour Institute');
  await registration.getByLabel('Billing address').fill('1 Quay Street, Rotterdam');
  await registration.getByLabel('Country').selectOption('NL');
  await save.click();

  // Then the amount, and the payment. No provider is set up here, so the app
  // shows its test payment, which moves no money.
  await expect(registration.getByText('To pay')).toBeVisible();
  await expect(registration.getByText(/120[.,]00/)).toBeVisible();
  await expect(registration.getByText('Early rate')).toBeVisible();
  await page.route(
    '**/papers/*/registration',
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: {
          ...(await response.json()),
          audience: 'STUDENT',
          latestVerification: {
            status: 'REJECTED',
            scanStatus: 'CLEAN',
            note: 'Show the current academic year.',
          },
        },
      });
    },
    { times: 1 },
  );
  await page.reload();
  await expect(registration.getByText(/Show the current academic year/)).toBeVisible();
  await expect(registration.getByRole('button', { name: 'Upload replacement' })).toBeDisabled();
  await expect(registration.getByRole('button', { name: 'Pay now' })).toHaveCount(0);
  await page.reload();
  const pay = registration.getByRole('button', { name: 'Pay now' });
  await pay.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'No money moves' })).toBeVisible();
  await dialog.getByText('Cancel', { exact: true }).click();
  await expect(registration.getByText('Checkout closed', { exact: true })).toBeVisible();
  await pay.click();
  await page.route('**/registration/payment/verify', (route) => route.abort(), { times: 1 });
  await dialog.getByRole('button', { name: 'Complete the test payment' }).click();
  await expect(pay).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 850 });
  await registration.getByRole('button', { name: 'Check payment status' }).click();
  await expect(registration.getByText('This paper is registered')).toBeVisible();
  await expect(registration.getByText('1 Quay Street, Rotterdam')).toBeVisible();
  await expect(registration.getByRole('button', { name: 'Pay now' })).toHaveCount(0);

  // With registration done, the final version is what is left.
  await expect(nextStep(page).getByText('Upload the final version')).toBeVisible();
  const final = section(page, 'Final version');
  await final
    .locator('input[type="file"]')
    .setInputFiles({ name: 'final.pdf', mimeType: 'application/pdf', buffer: PDF });
  await final.getByRole('button', { name: 'Upload the final version' }).click();
  await expect(final.getByText('Your final version is in.')).toBeVisible({ timeout: 90_000 });
  await expect(final.getByText('final.pdf')).toBeVisible();
  await expect(nextStep(page).getByText('You are all set')).toBeVisible();
  await expect(final.getByRole('button', { name: 'Replace the final version' })).toBeVisible();

  await final
    .locator('input[type="file"]')
    .setInputFiles({ name: 'replacement.pdf', mimeType: 'application/pdf', buffer: PDF });
  await final.getByRole('button', { name: 'Replace the final version' }).click();
  await expect(final.getByText('replacement.pdf', { exact: true })).toBeVisible({ timeout: 90000 });
  await expect(
    page
      .getByRole('complementary', { name: 'Paper tools' })
      .getByRole('button', { name: /PDF Final version/ }),
  ).toHaveCount(2, { timeout: 90000 });

  // The invoice is made in the background and then offered.
  await expect(async () => {
    await page.reload();
    await expect(registration.getByRole('button', { name: /^Open invoice / })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });
  await page.route('**/registration/invoice', (route) => route.abort(), { times: 1 });
  await registration.getByRole('button', { name: /^Open invoice / }).click();
  await expect(registration.getByRole('button', { name: 'Retry invoice' })).toBeVisible();
});

test('an author withdraws a paper that is not in review yet, with a reason', async ({
  browser,
}) => {
  const page = await asAuthor(browser);
  await page.goto(`/c/${conferenceId}/papers/${papers.withdraw}`);
  await page.getByRole('button', { name: 'Withdraw this paper' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Withdraw this paper?' })).toBeVisible();
  const confirm = dialog.getByRole('button', { name: 'Withdraw the paper' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Why are you withdrawing it?').fill('We found an error in the data.');
  await confirm.click();
  await expect(nextStep(page).getByText('This paper was withdrawn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Withdraw this paper' })).toHaveCount(0);

  await page.goto(`/c/${conferenceId}/papers/${papers.withdraw}/submitted`);
  await expect(page.getByRole('heading', { name: 'This paper was withdrawn' })).toBeVisible();
  // Once reviewing has started, withdrawing goes through the organisers.
  await page.goto(`/c/${conferenceId}/papers/${papers.accept}`);
  await expect(page.getByText('To withdraw this paper now, write to the organisers')).toBeVisible();
});

test('an author reads the reviews and answers them while the response is open', async ({
  page,
}) => {
  await signIn(page, 'author1@example.org', demoPassword!);
  const card = page.locator('section', { has: page.getByRole('heading', { name: WORKSHOP }) });
  await card.getByRole('link', { name: 'Open', exact: true }).click();
  await page.getByRole('link', { name: 'Sediment load estimates from turbidity sensors' }).click();

  await expect(nextStep(page).getByText('Respond to the reviews')).toBeVisible();
  const reviews = section(page, 'Reviews');
  await expect(reviews.getByText('Review 1')).toBeVisible();
  await expect(reviews.getByText('Review 2')).toBeVisible();
  await expect(reviews.getByText('Their names are not shown.')).toBeVisible();

  const response = section(page, 'Your response');
  const text = `We thank the reviewers. Units are added to every axis. (${run})`;
  await response.getByLabel('Your response to the reviews').fill(text);
  await expect(response.getByText(/Draft saved on this device/)).toBeVisible();
  await page.reload();
  await expect(response.getByLabel('Your response to the reviews')).toHaveValue(text);
  await response.getByRole('button', { name: /Send (your|the changed) response/ }).click();
  await expect(response.getByText('Your response is sent.')).toBeVisible();
  await page.reload();
  await expect(response.getByLabel('Your response to the reviews')).toHaveValue(text);

  // Provide a released-review alert independent of the demo inbox's read state.
  const address = new URL(page.url());
  const id = address.pathname.split('/').pop()!;
  await page.route('**/inbox?*', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id,
            kind: 'REVIEW',
            version: 1,
            paperId: id,
            roundId: null,
            title: 'Read the released reviews',
            updatedAt: new Date().toISOString(),
            unread: false,
            href: address.pathname,
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await page.goto(address.pathname.replace(/\/papers\/.*$/, '/updates'));
  await page.getByRole('link', { name: 'Read the released reviews' }).click();
  await expect(page.locator('#reviews')).toBeFocused();
  // A paper that was not accepted shows the decision and the reviews, and asks for nothing.
  await page.goto(page.url().replace(/\/papers\/.*$/, '/papers'));
  await page.getByRole('link', { name: 'A survey of open river temperature datasets' }).click();
  await expect(section(page, 'Decision').getByText('Not accepted', { exact: true })).toBeVisible();
  await expect(nextStep(page).getByText('Your paper was not accepted')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your revision' })).toHaveCount(0);
});
