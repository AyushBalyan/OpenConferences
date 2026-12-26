import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { signInWithCode, stamp } from './support/people';

/**
 * The chair role (Phase 4, step 4): Overview, Submissions, and the paper page
 * as the people who run reviews see it, then the Reviews workspace. The demo
 * symposium is in the middle of reviewing. The first tests only read it; the
 * workspace test assigns a reviewer and takes them off again, so it leaves
 * the papers as it found them.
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

  // The figures, each in its own section with a picture of them.
  const section = (name: string) =>
    page.locator('section', { has: page.getByRole('heading', { name, exact: true }) });
  await expect(page.getByText('Papers submitted', { exact: true })).toBeVisible();
  await expect(section('Reviews').getByText('Reviews in', { exact: true })).toBeVisible();
  await expect(
    section('Reviews').getByRole('img', { name: /Reviews by how far they are/ }),
  ).toBeVisible();
  await expect(section('Decisions').getByText('Papers decided')).toBeVisible();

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

test('a chair explores submission activity and review analytics without registration data', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Analytics' })
    .click();
  const chart = page.getByRole('slider', { name: 'Explore submission periods' });
  await page.getByRole('button', { name: 'Days', exact: true }).click();
  await chart.press('Home');
  await expect(chart).toHaveAttribute('aria-valuenow', '1');
  await expect(chart).toHaveAttribute('aria-valuetext', /cumulative/);
  const tabs = page.getByRole('group', { name: 'Analytics view' });
  await expect(tabs.getByRole('button', { name: 'Registration' })).toHaveCount(0);
  await tabs.getByRole('button', { name: 'Reviews' }).click();
  const report = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  expect((await report).suggestedFilename()).toBe('reviews.csv');
  await expect(page.getByRole('img', { name: /Reviews by how far they are/ })).toBeVisible();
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

  // Page search respects the chair's permissions and closes even with a query.
  await page.getByRole('button', { name: 'Search conference pages' }).click();
  const finder = page.getByRole('dialog');
  await expect(finder.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await finder.getByLabel('Find a page').fill('Reviews');
  await expect(finder.getByRole('link', { name: 'Reviews' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(finder).toBeHidden();

  // The details open over the list, with the authors.
  const title = 'Tide-gauge anomaly detection with change-point models';
  await page
    .getByRole('row', { name: new RegExp(title) })
    .getByRole('button', { name: new RegExp(title) })
    .click();
  const panel = page.getByRole('dialog', { name: title });
  const contacts = panel.getByRole('list', { name: 'Author details' });
  await expect(contacts.getByText('Nora Varga')).toBeVisible();
  await expect(contacts.getByText('Delta University').first()).toBeVisible();
  await expect(contacts.getByRole('link', { name: 'author1@example.org' })).toHaveAttribute(
    'href',
    'mailto:author1@example.org',
  );
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const paperButton = page.getByRole('row', { name: new RegExp(title) }).getByRole('button');
  await expect(paperButton).toBeFocused();
  await paperButton.click();
  await panel.getByRole('link', { name: 'Open the paper page' }).click();

  await expect(
    page
      .getByRole('list', { name: 'Author details' })
      .getByRole('link', { name: 'author1@example.org' }),
  ).toBeVisible();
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

test('a chair assigns through a draft, confirms once, and releases a reviewer with a reason', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Reviews' })
    .click();
  await expect(page.getByRole('heading', { name: 'Reviews', level: 1 })).toBeVisible();

  // The summary and the chip select the same queue and toggle back to All.
  const gaps = page.getByRole('button', { name: /Papers with open slots/ });
  await gaps.click();
  await expect(gaps).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Needs reviewers\s*2$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await gaps.click();
  await expect(gaps).toHaveAttribute('aria-pressed', 'false');

  // The queue of papers that still need reviewers, kept in the address.
  await page.getByRole('button', { name: /^Needs reviewers\s*2$/ }).click();
  await expect(page).toHaveURL(/queue=NEEDS_REVIEWERS/);
  await expect(page.getByRole('row', { name: /Tide-gauge anomaly detection/ })).toHaveCount(0);

  // A paper already in review with one reviewer, so releasing puts it back as it was.
  const title = 'A shared vocabulary for coastal sensor metadata';
  await page
    .getByRole('row', { name: new RegExp(title) })
    .getByRole('button', { name: new RegExp(title) })
    .click();
  const panel = page.getByRole('dialog', { name: title });
  await expect(panel.getByText('1 of the 2 reviewers it needs')).toBeVisible();

  // Adding to the draft saves nothing yet.
  await panel
    .getByRole('listitem')
    .filter({ hasText: 'reviewer3@example.org' })
    .getByRole('button', { name: 'Add to draft' })
    .click();
  const bar = page.getByRole('status').filter({ hasText: 'in your draft' });
  await expect(bar).toContainText('1 assignment in your draft');
  await expect(bar).toContainText('Nothing is saved or emailed yet');

  // The draft is still there after leaving the page.
  await page.reload();
  await expect(bar).toContainText('1 assignment in your draft');

  // The sheet covers the page, so it is closed before going on behind it.
  await page.getByRole('button', { name: 'Close details' }).click();
  // One confirmation, grouped by reviewer, with the count on the button.
  await bar.getByRole('button', { name: 'Review and confirm' }).click();
  const confirm = page.getByRole('dialog', { name: 'Confirm these assignments' });
  await expect(confirm.getByText('Rosa Pereira', { exact: true })).toBeVisible();
  await expect(
    confirm.getByText('Has 2 papers to review. This gives them 1 more, 3 in all.'),
  ).toBeVisible();
  await confirm.getByRole('button', { name: 'Assign 1 paper' }).click();
  await expect(
    page.getByText(/1 paper is assigned, and 1 reviewer has been emailed/),
  ).toBeVisible();
  await expect(bar).toHaveCount(0);

  // The paper has its reviewers now, so it has left the queue. It is found under All.
  await page.getByRole('button', { name: /^All\s*\d+$/ }).click();
  await page
    .getByRole('row', { name: new RegExp(title) })
    .getByRole('button', { name: new RegExp(title) })
    .click();
  await expect(panel.getByText('2 of the 2 reviewers it needs')).toBeVisible();

  // Release needs a reason, and the paper needs a reviewer again.
  await panel
    .getByRole('listitem')
    .filter({ hasText: 'Rosa Pereira' })
    .getByRole('button', { name: 'Release' })
    .click();
  const release = page.getByRole('dialog', { name: 'Take Rosa Pereira off this paper?' });
  await release.getByLabel('Why are you releasing them?').fill('Assigned by a browser test.');
  await release.getByRole('button', { name: 'Release Rosa Pereira' }).click();
  await expect(release).toHaveCount(0);
  await expect(panel.getByText('1 of the 2 reviewers it needs')).toBeVisible();
  await expect(
    panel.getByRole('listitem').filter({ hasText: 'reviewer3@example.org' }),
  ).toContainText('Was on this paper before');
});

test('a chair reads a reminder before sending it, from the reviewer view', async ({ browser }) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Reviews' })
    .click();
  await page.getByRole('button', { name: 'By reviewer' }).click();
  await expect(page).toHaveURL(/view=reviewers/);

  // The queue of reviewers with something overdue.
  await page.getByRole('button', { name: /^Overdue\s*\d+$/ }).click();
  const name = 'Rana Lindqvist';
  await page
    .getByRole('row', { name: new RegExp(name) })
    .getByRole('button', { name: new RegExp(name) })
    .click();
  const panel = page.getByRole('dialog', { name });
  await panel.getByRole('button', { name: 'Send reminder' }).click();

  const first = page.getByRole('dialog', { name: `Remind ${name}` });
  await expect(first.getByLabel(/Mapping mangrove loss.*\(overdue\)/)).toBeChecked();
  await first.getByRole('button', { name: 'Read the email' }).click();
  const second = page.getByRole('dialog', { name: 'Read the email, then send it' });
  await expect(second.getByText(/Mapping mangrove loss from radar time series/)).toBeVisible();
  await second.getByRole('button', { name: 'Send the reminder' }).click();
  // A reviewer gets at most one such email a day, so a second run says so.
  await expect(
    page.getByText(/is on its way to Rana Lindqvist|was already sent a reminder today/),
  ).toBeVisible();
});

test('a chair writes to chosen reviewers, reads the message, sends it, and finds it in the email log', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Messages' })
    .click();
  await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();

  const subject = `Programme note ${stamp()}`;
  await page.getByLabel('To', { exact: true }).selectOption({ label: 'Reviewers' });
  await page.getByLabel('Only the ones I choose').check();
  await page.getByLabel('Search recipients').fill('reviewer1@example.org');
  await page.getByLabel(/Rana Lindqvist \(reviewer1@example\.org\)/).check();
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Message', { exact: true }).fill('The programme is out.\nThank you.');
  const preview = page.getByRole('region', { name: 'Message preview' });
  await expect(preview).toContainText(subject);
  await expect(preview).toContainText('reviewer1@example.org');
  await page.getByRole('button', { name: 'Read it, then send' }).click();

  const confirm = page.getByRole('dialog', { name: 'Send this to 1 person?' });
  await expect(confirm.getByText(subject)).toBeVisible();
  await expect(confirm.getByText(/To Rana Lindqvist/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Send to 1 person' }).click();
  await expect(page.getByText('Your message is on its way to 1 person.')).toBeVisible();
  await expect(page.getByLabel('Subject')).toHaveValue('');

  // The email log shows it, with where it stands.
  await page.getByRole('button', { name: 'Email log' }).click();
  await expect(page).toHaveURL(/view=log/);
  await page.getByLabel('Search by address or subject').fill(subject);
  const row = page.getByRole('row', { name: new RegExp(subject) });
  await expect(row).toContainText('To reviewer1@example.org');
  await expect(row).toContainText(/Queued|Sent/);
  await row.getByRole('button', { name: new RegExp(subject) }).click();
  await expect(page.getByRole('dialog', { name: subject })).toContainText(
    'Kind of email: conference.message',
  );
});

test('a chair invites a reviewer with what they work on, withdraws the invitation, and sees the members', async ({
  browser,
}) => {
  const page = await asChair(browser);
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'People' })
    .click();
  await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();

  // Invite with a name and a research field, as a link to send by hand.
  const email = `e2e-people-${stamp()}@example.org`;
  await page.getByRole('button', { name: 'Invite a reviewer' }).click();
  await expect(page.getByRole('dialog', { name: 'Invite a reviewer' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name (optional)').fill('Dr Lena Fischer');
  const fields = page.getByLabel('Research fields (optional)');
  await fields.fill('tide gauges');
  await fields.press('Enter');
  await page.getByLabel('Only make a link, which I will send myself').check();
  await page.getByRole('button', { name: 'Make the link' }).click();
  await expect(page.getByText(`The invitation for ${email} is ready.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy the link' })).toBeVisible();

  // It is in the list with what was given, waiting for an answer.
  await page.getByLabel('Search by name, email or research field').fill(email);
  const row = page.getByRole('row', { name: /Dr Lena Fischer/ });
  await expect(row).toContainText('tide gauges');
  await expect(row).toContainText('Waiting for an answer');

  // Withdrawing asks first.
  await row.getByRole('button', { name: /Dr Lena Fischer/ }).click();
  const panel = page.getByRole('dialog', { name: 'Dr Lena Fischer' });
  await panel.getByRole('button', { name: 'Withdraw' }).click();
  const confirm = page.getByRole('dialog', { name: 'Withdraw the invitation to Dr Lena Fischer?' });
  await confirm.getByRole('button', { name: 'Withdraw the invitation' }).click();
  await expect(page.getByText(`The invitation to ${email} is withdrawn.`)).toBeVisible();
  await expect(row).toContainText('Withdrawn');
  await expect(panel.getByRole('button', { name: 'Invite again' })).toBeVisible();

  // The sheet covers the page, so it is closed before going on behind it.
  await page.getByRole('button', { name: 'Close details' }).click();
  // Members: everyone in the conference, to look at.
  await page.getByRole('button', { name: 'Members' }).click();
  await expect(page).toHaveURL(/view=members/);
  await expect(page.getByText('An organiser changes who has which role.')).toBeVisible();
  await page.getByRole('button', { name: /^Chairs\s*1$/ }).click();
  await expect(page.getByRole('row', { name: /Chidi Okafor/ })).toContainText('Chair');
  await page
    .getByRole('group', { name: 'Show members' })
    .getByRole('button', { name: /^Everyone/ })
    .click();
  await page.getByLabel('Search by name or email').fill('reviewer1@');
  await expect(page.getByRole('row', { name: /Rana Lindqvist/ })).toContainText('Reviewer');
});

test('a chair retries only unconfirmed decisions after a partial batch', async ({ browser }) => {
  const page = await asChair(browser);
  const entries = ['Sunlight and coastal wetlands', 'Monitoring tidal flows'].map(
    (paperTitle, index) => ({
      id: 'decision-' + index,
      paperId: 'paper-' + index,
      roundId: 'cycle-' + index,
      submissionNumber: 'C-10' + index,
      paperTitle,
      outcome: 'ACCEPT',
      createdAt: new Date().toISOString(),
      notifiedAt: null,
    }),
  );
  await page.route('**/conferences/*/decisions?limit=*', (route) =>
    route.fulfill({ json: { data: entries, nextCursor: null } }),
  );
  await page.route('**/notification-logs?*', (route) =>
    route.fulfill({ json: { data: [], nextCursor: null } }),
  );
  const attempts: string[] = [];
  await page.route('**/rounds/*/decisions/notify', (route) => {
    const paper = route.request().postDataJSON().paperIds[0];
    attempts.push(paper);
    return route.fulfill({
      json: { notifiedCount: attempts.length === 2 ? 0 : 1, message: 'Simulated delivery' },
    });
  });
  await openSymposium(page);
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Decisions' })
    .click();
  await page.getByRole('button', { name: /^Recorded 2$/ }).click();
  await page.getByRole('button', { name: 'Send all 2' }).click();
  await page.getByRole('button', { name: 'Send 2', exact: true }).click();
  await expect(page.getByText('1 accepted for delivery · 1 unconfirmed')).toBeVisible();
  await page.getByRole('button', { name: 'Review and retry 1' }).click();
  await page.getByRole('button', { name: 'Send 1', exact: true }).click();
  await expect(page.getByText('1 accepted for delivery · 0 unconfirmed')).toBeVisible();
  expect(attempts).toEqual(['paper-0', 'paper-1', 'paper-1']);
});
