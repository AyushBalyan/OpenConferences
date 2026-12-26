import { emailedCode } from './support/emails';
import { expect, test } from '@playwright/test';

/**
 * The Phase 3 reference flow: an author follows a conference's submit link,
 * creates an account, and submits a paper. It runs against the real API,
 * worker, database, Redis and file store. One request is blocked to test a failed save.
 */

const submitLink = process.env.E2E_SUBMIT_LINK;

// The smallest file a PDF reader accepts.
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'trailer<</Root 1 0 R>>\n%%EOF\n',
);

test.beforeAll(() => {
  expect(submitLink, 'Run these tests with infra/redesign/e2e.sh').toBeTruthy();
});

test('an author submits a paper from a submit link', async ({ page }) => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `e2e-author-${stamp}@example.org`;
  const password = `e2e-${stamp}-${Math.random().toString(36).slice(2)}`;
  const title = `Tide-gauge anomaly detection ${stamp}`;

  // 1. The landing page names the conference before any sign-in.
  await page.goto(new URL(submitLink!).pathname);
  await expect(
    page.getByRole('heading', { name: 'Example Conference on Open Research' }),
  ).toBeVisible();
  await expect(page.getByText('Example Research Society invites submissions to')).toBeVisible();
  await expect(page.getByText('Submissions close')).toBeVisible();
  await page.getByRole('link', { name: 'Create an account to submit' }).click();

  const context = page.getByRole('link', { name: /Example Conference on Open Research/ });
  await expect(context).toContainText('Example Research Society');
  await expect(context).toContainText('Submissions close');
  // 2. Account details, then the emailed code, on one page.
  await page.getByLabel('Your name').fill('Nora Varga');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Affiliation').fill('Delta University');
  await page.getByLabel('Password').fill(password);
  const started = new Date(Date.now() - 2000);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await expect(context).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.email_verify', email, started));

  // 3. Straight to the form, signed in. The draft is saved as it is typed.
  await expect(page.getByRole('heading', { name: 'Submit a paper' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit paper' });
  await expect(submit).toBeDisabled();
  await expect(page.getByText('Add your PDF', { exact: true })).toBeVisible();

  await page.getByLabel('Title').fill(title);
  await expect(page.getByText('Start with a title and abstract')).toBeVisible();
  await expect(page).not.toHaveURL(/\?paper=/);
  await page.getByLabel('Abstract').fill('We detect anomalies in tide-gauge records.');
  await page.getByLabel('Keywords').fill('tide gauges');
  await page.getByLabel('Keywords').press('Enter');
  await expect(page.getByRole('button', { name: 'Remove tide gauges' })).toBeVisible();
  await expect(page.getByText('Draft saved')).toBeVisible();
  await expect(page).toHaveURL(/\?paper=/);

  // The author is listed as corresponding, with the affiliation given at sign-up.
  await expect(page.getByText('1. Nora Varga')).toBeVisible();
  await expect(page.getByText(`${email} · Delta University`)).toBeVisible();
  await expect(page.getByText('Corresponding author', { exact: true })).toBeVisible();

  // A co-author is added and moved to first place.
  await page.getByLabel('Name', { exact: true }).fill('Ade Idowu');
  await page.getByLabel('Email').fill('a.idowu@example.org');
  await page.getByLabel('Affiliation', { exact: true }).fill('River Institute');
  await page.getByRole('button', { name: 'Add author' }).click();
  await expect(page.getByText('2. Ade Idowu')).toBeVisible();
  await page.getByRole('button', { name: 'Move Ade Idowu up' }).click();
  await expect(page.getByText('1. Ade Idowu')).toBeVisible();
  await expect(page.getByText('2. Nora Varga')).toBeVisible();

  // A file that is not a PDF is refused before anything is sent.
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await expect(page.getByText('Choose a PDF file. Other formats are not accepted.')).toBeVisible();

  // The PDF goes to the file store and is checked by the worker.
  await file.setInputFiles({ name: 'varga.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByText('Uploaded and checked. Ready to submit.')).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByText('Ready to submit', { exact: true })).toBeVisible();

  // The draft survives leaving and coming back.
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveValue(title);
  await expect(page.getByText('1. Ade Idowu')).toBeVisible();
  await expect(page.getByText('Uploaded and checked. Ready to submit.')).toBeVisible();

  await expect(
    page.getByRole('navigation', { name: 'Submission progress' }).getByText('3 / 3'),
  ).toBeVisible();
  // Block the update to make sure a failed save cannot submit the previous version.
  const draftUrl = '**/papers/' + new URL(page.url()).searchParams.get('paper');
  await page.route(draftUrl, (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await page.getByLabel('Title').fill(title + ' (unsaved change)');
  await expect(page.getByText('Save failed', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/submit\?paper=/);
  await expect(submit).toBeDisabled();
  await page.unroute(draftUrl);
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveValue(title);

  // 4. Submit, and see the number.
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Your paper is in' })).toBeVisible();
  await expect(page.getByText(/^EXAMPLECONFERENCE-[2-9A-Z]{4}$/)).toBeVisible();
  await expect(page.getByText(`We emailed a confirmation to ${email}.`)).toBeVisible();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy number' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'My papers', exact: true }).last()).toHaveAttribute(
    'href',
    /\/papers$/,
  );
  // 5. The paper page says nothing is needed from the author.
  await page.getByRole('link', { name: "Go to the paper's page" }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Nothing for you to do right now' }),
  ).toBeVisible();
  await expect(page.getByText('Ade Idowu, Nora Varga')).toBeVisible();

  await expect(page.getByRole('list', { name: 'Author details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Submission · V1/ })).toBeVisible();

  // A submitted paper can no longer be opened in the form.
  const paperUrl = page.url();
  await page.goto(
    `${paperUrl.replace(/\/papers\/.*/, '')}/submit?paper=${paperUrl.split('/').pop()}`,
  );
  await expect(page).toHaveURL(paperUrl);

  // 6. The frame: the menu offers the author's screens, and Home lists the conference.
  await expect(
    page
      .getByRole('navigation', { name: 'Conference' })
      .getByRole('link', { name: 'Submit a paper' }),
  ).toBeVisible();
  await expect(page.getByText('You are an author', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Example Conference on Open Research' }),
  ).toBeVisible();
  await expect(page.getByText('1 paper', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My papers', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toBeVisible();

  // 7. After signing out, a signed-in address asks for sign-in and then returns there.
  await page.getByRole('button', { name: 'Nora Varga' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto(paperUrl);
  await expect(page).toHaveURL(/\/account\/sign-in\?next=/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(paperUrl);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // Return with an active session, then switch accounts without losing the link.
  const path = new URL(submitLink!).pathname;
  await page.goto(path);
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start a draft' }).click();
  await expect(page.getByText('Start with a title and abstract')).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await page.goto(path);
  await page.getByRole('button', { name: 'Sign out and use another account' }).click();
  await expect(page).toHaveURL(/\/account\/sign-in\?submit=/);
  await expect(context).toHaveAttribute('href', path);
});

test('the flow works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(new URL(submitLink!).pathname);
  await expect(page.getByRole('link', { name: 'Create an account to submit' })).toBeVisible();
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(sideways).toBe(false);
});

test('a link that matches no conference says so', async ({ page }) => {
  await page.goto('/submit/11111111-1111-4111-8111-111111111111');
  await expect(page.getByRole('heading', { name: "This submit link isn't valid" })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create an account to submit' })).toHaveCount(0);
});

test('the form sends someone who is not signed in to sign in', async ({ page }) => {
  await page.goto('/c/11111111-1111-4111-8111-111111111111/submit');
  await expect(page).toHaveURL(/\/account\/sign-in/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('Visitors can explore sample data, sign in or reach the missing page', async ({ page }) => {
  await page.goto('/');
  const demo = page.getByRole('region', { name: 'Interactive conference demo' });
  await demo.getByRole('slider').press('Home');
  await expect(demo.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Week 1, 8');
  await demo.getByRole('button', { name: 'Submissions' }).click();
  await demo.getByRole('button', { name: 'In review' }).click();
  await expect(demo.getByRole('listitem')).toHaveCount(2);
  await demo.getByRole('button', { name: 'Reviews' }).click();
  await demo.getByRole('button', { name: /Ravi Mehta/ }).click();
  await expect(demo.getByText('4 of 5 reviews complete')).toBeVisible();
  await demo.getByRole('button', { name: 'Decisions' }).click();
  await demo.getByRole('button', { name: 'Revise' }).click();
  await expect(demo.getByText(/Please revise your paper/)).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/account\/sign-in$/);
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: "This page isn't here" })).toBeVisible();
});
