import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { signInWithCode, stamp } from './support/people';

/**
 * The organiser role (Phase 4, step 5), on the demo symposium. Each test
 * leaves the conference as it found it.
 */

const demoPassword = process.env.DEMO_PASSWORD;
const SYMPOSIUM = 'Example Symposium on Coastal Data';
const WORKSHOP = 'Example Workshop on River Data';
const OPEN_CONFERENCE = 'Example Conference on Open Research';
let signedIn: Awaited<ReturnType<BrowserContext['storageState']>>;

async function asOrganiser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: signedIn });
  return context.newPage();
}

async function openMenu(page: Page, item: string, conference = SYMPOSIUM) {
  await page.goto('/');
  const card = page.locator('section', { has: page.getByRole('heading', { name: conference }) });
  await card.getByRole('link', { name: 'Open', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: item })
    .click();
  await expect(page.getByRole('heading', { name: item, level: 1 })).toBeVisible();
}

/**
 * Types into a field of a form that refreshes itself after a save. Typing at
 * the instant of a refresh can merge with the old value, so it is repeated
 * until the field holds what was typed.
 */
async function type(field: Locator, value: string) {
  await expect(async () => {
    await field.fill(value);
    await expect(field).toHaveValue(value, { timeout: 1000 });
  }).toPass();
}

/** Settings are locked until the pencil of a section is pressed. */
async function unlock(page: Page, section: string) {
  await page.getByRole('button', { name: `Edit ${section}`, exact: true }).click();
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
  const panel = page.getByRole('dialog', { name: 'Pia Lindahl' });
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

  // Pending members open their invitation directly.
  await page.getByRole('button', { name: /Pending invitations/ }).click();
  await row.getByRole('button', { name: /Dr Tove Halvorsen/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Dr Tove Halvorsen' }).getByText('Chair', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Dr Tove Halvorsen' })
    .getByRole('button', { name: 'Withdraw' })
    .click();
  await page
    .getByRole('dialog', { name: /Withdraw the invitation/ })
    .getByRole('button', { name: 'Withdraw the invitation' })
    .click();
  await expect(page.getByText(`The invitation to ${email} is withdrawn.`)).toBeVisible();
});

test('an organiser follows registrations: the list, one registration, more time and the early price', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);

  // Overview carries the money figures for an organiser.
  await page.goto('/');
  await page
    .locator('section', { has: page.getByRole('heading', { name: WORKSHOP }) })
    .getByRole('link', { name: 'Open' })
    .click();
  const figures = page.locator('section', {
    has: page.getByRole('heading', { name: 'Registration and money' }),
  });
  await expect(figures.getByText('Net receipts', { exact: true })).toBeVisible();
  await figures.getByRole('link', { name: /unpaid/ }).click();
  await expect(page).toHaveURL(/registration\?show=unpaid/);
  await expect(page.getByRole('heading', { name: 'Registration', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Finance', exact: true }).click();
  await expect(page).toHaveURL(/view=finance/);
  await expect(page.getByText('Net receipts', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Net receipts by audience' })).toBeVisible();
  await page.getByRole('button', { name: 'Registrations', exact: true }).click();

  // The workshop has one accepted paper waiting for payment. No student rate, so no proof view.
  await expect(page.getByRole('button', { name: 'Student proof' })).toHaveCount(0);
  const title = 'Gap-filling river gauge records with neighbouring stations';
  const row = page.getByRole('row', { name: new RegExp(title) });
  await expect(row).toContainText('Waiting for payment');
  await page.getByRole('button', { name: /^Paid\s*0$/ }).click();
  await expect(page.getByText('No registrations match')).toBeVisible();
  await page.getByRole('button', { name: /^All\s*1$/ }).click();

  // The export is the list as filtered.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export as CSV' }).click();
  expect((await download).suggestedFilename()).toBe('registrations.csv');
  await expect(page.getByText('Exported 1 registration.')).toBeVisible();

  await row.getByRole('button', { name: new RegExp(title) }).click();
  const panel = page.getByRole('dialog', { name: title });
  await expect(panel.getByText('Billing details', { exact: true })).toBeVisible();
  await expect(panel.getByText('Payments', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Refund a payment' })).toHaveCount(0);

  // More time to pay, for this paper only.
  const later = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await panel.getByLabel('New payment date').fill(later);
  await panel.getByRole('button', { name: 'Change the payment date' }).click();
  await expect(page.getByText('The payment date for this paper is changed.')).toBeVisible();

  // The early price for this paper, given and taken away again.
  await panel.getByLabel('Early price until').fill(later);
  await panel.getByRole('button', { name: 'Keep the early price' }).click();
  await expect(
    page.getByText('This paper keeps the early price until the date you chose.'),
  ).toBeVisible();
  await panel.getByRole('button', { name: 'Remove it' }).click();
  await expect(page.getByText('This paper no longer has its own early price date.')).toBeVisible();
});

test('a refund asks for an amount within what was paid, and a reason', async ({ browser }) => {
  const page = await asOrganiser(browser);
  // The author tests pay for a registration in the open test conference.
  await openMenu(page, 'Registration', OPEN_CONFERENCE);
  await page.getByRole('button', { name: /^Paid\s*\d+$/ }).click();
  await expect(page).toHaveURL(/show=paid/);
  await expect(page.getByRole('row').filter({ hasText: 'Waiting for payment' })).toHaveCount(0);
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  // The details panel, not the menu beside the page.
  const panel = page.locator('[data-detail-sheet]');
  await expect(panel.getByText(/has been paid and not refunded/)).toBeVisible();
  await panel.getByRole('button', { name: 'Refund a payment' }).click();

  const refund = page.getByRole('dialog', { name: 'Refund this registration?' });
  const go = refund.getByRole('button', { name: /^Refund/ });
  await expect(go).toBeDisabled();
  await refund.getByLabel(/^Amount in/).fill('999999');
  await expect(refund.getByText(/Enter an amount up to/)).toBeVisible();
  await refund.getByLabel(/^Amount in/).fill('1');
  await expect(refund.getByText(/After refund/)).toBeVisible();
  await refund.getByLabel('Why are you refunding it?').fill('Checked by a browser test.');
  await expect(go).toBeEnabled();
  // Nothing is refunded: the test stops here.
  await refund.getByRole('button', { name: 'Cancel' }).first().click();
  await expect(refund).toHaveCount(0);
});

test('an organiser sets dates, sees the submit link, and switches a feature on and off', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', OPEN_CONFERENCE);

  // Submissions are open in the test conference, with the link authors start from.
  const submissions = page.locator('section', {
    has: page.getByRole('heading', { name: 'Submissions' }),
  });
  await expect(submissions.getByText('Open for submissions')).toBeVisible();
  const sharing = page.locator('section', {
    has: page.getByRole('heading', { name: 'The submit link' }),
  });
  await expect(sharing.getByText(/\/submit\//)).toBeVisible();
  await submissions.getByRole('button', { name: 'Close submissions now' }).click();
  const closing = page.getByRole('dialog', { name: 'Close submissions now?' });
  await closing.getByRole('button', { name: 'Keep them open' }).click();
  await expect(closing).toHaveCount(0);

  // A date is typed in the conference's time zone and is still there after a reload.
  const dates = page.locator('section', { has: page.getByRole('heading', { name: 'Dates' }) });
  const save = dates.getByRole('button', { name: 'Save dates' });
  const decision = dates.getByLabel('Decisions are due', { exact: false }).first();
  // Locked until the pencil is pressed: nothing can be typed, and there is nothing to save.
  await expect(decision).toBeDisabled();
  await expect(save).toHaveCount(0);
  await unlock(page, 'dates');
  await expect(decision).toBeEnabled();
  await expect(save).toBeDisabled();
  const year = new Date().getFullYear() + 2;
  // A different minute each run, so the date always changes.
  const typed = `${year}-03-01T12:${String(10 + Math.floor(Math.random() * 50))}`;
  await decision.fill(typed);
  await save.click();
  await expect(page.getByText('The dates are saved.')).toBeVisible();
  // Saving locks the card again.
  await expect(decision).toBeDisabled();
  await page.reload();
  await expect(dates.getByLabel('Decisions are due', { exact: false }).first()).toHaveValue(typed);

  // Features: switching one on adds its dates, and switching it off takes them away.
  await page.getByRole('tab', { name: 'Features' }).click();
  await expect(page).toHaveURL(/section=features/);
  await expect(page.getByLabel('Reviewer bidding')).toHaveCount(0);
  await expect(page.getByLabel('Student rate', { exact: true })).toBeDisabled();
  await unlock(page, 'features');
  await expect(page.getByText('Changes save immediately.')).toBeVisible();
  const student = page.getByLabel('Student rate', { exact: true });
  const wasOn = await student.isChecked();
  await student.click();
  await expect(page.getByText(`Student rate is ${wasOn ? 'off' : 'on'}.`)).toBeVisible();
  await page.getByLabel('Student rate', { exact: true }).click();
  await expect(page.getByText(`Student rate is ${wasOn ? 'on' : 'off'}.`)).toBeVisible();

  // Rules are checked before they are saved.
  const lead = page.getByLabel('Days before a date that a reminder goes out');
  const before = await lead.inputValue();
  await unlock(page, 'rules');
  await type(lead, '99');
  await expect(page.getByText('Enter a whole number from 1 to 30.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save rules' })).toBeDisabled();
  await type(lead, before === '5' ? '4' : '5');
  await page.getByRole('button', { name: 'Save rules' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(lead).toBeDisabled();
  await unlock(page, 'rules');
  await type(lead, before);
  await page.getByRole('button', { name: 'Save rules' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
});

test('an organiser changes the review form, which becomes a new version', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', OPEN_CONFERENCE);
  await page.getByRole('tab', { name: 'Review form' }).click();
  await expect(page).toHaveURL(/section=review-form/);
  const save = page.getByRole('button', { name: 'Save the review form' });
  await expect(page.getByRole('button', { name: 'Edit review form' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a criterion' })).toHaveCount(0);
  const first = page.getByRole('group', { name: 'Criterion 1', exact: true });
  await expect(first).toContainText('Originality');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.getByRole('tab', { name: 'Tracks' }).click();
  await page.getByRole('tab', { name: 'Review form' }).click();
  await expect(first).toContainText('Originality');
  await unlock(page, 'scored criteria');
  await expect(save).toBeDisabled();
  const count = await page.getByRole('group', { name: /^Criterion \d+$/ }).count();

  await page.getByRole('button', { name: 'Move Originality down' }).click();
  await expect(first.getByLabel('Name')).toHaveValue('Clarity');
  await page.getByRole('button', { name: 'Move Originality up' }).click();
  await expect(save).toBeDisabled();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1360, height: 920 });

  // A new criterion with a scale that cannot be saved says why.
  await page.getByRole('button', { name: 'Add a criterion' }).click();
  const added = page.getByRole('group', { name: `Criterion ${count + 1}` });
  await expect(page.getByText(`Criterion ${count + 1} needs a name.`)).toBeVisible();
  await expect(added.getByLabel('Name')).toBeFocused();
  await added.getByLabel('Name').fill('Reproducibility');
  await added.getByLabel('Lowest score').fill('5');
  await expect(
    page.getByText(/Reproducibility: the lowest score must be below the highest/),
  ).toBeVisible();
  await expect(save).toBeDisabled();
  await added.getByLabel('Lowest score').fill('1');
  await save.click();
  await expect(page.getByText(/The review form is saved as version \d+\./)).toBeVisible();

  // It is still there after a reload, and is taken out again to leave the form as it was.
  await page.reload();
  await expect(page.getByRole('group', { name: `Criterion ${count + 1}` })).toContainText(
    'Reproducibility',
  );
  await unlock(page, 'scored criteria');
  await page.getByRole('button', { name: 'Remove Reproducibility' }).click();
  await page.getByRole('button', { name: 'Save the review form' }).click();
  await expect(page.getByText(/The review form is saved as version \d+\./)).toBeVisible();
  await expect(page.getByRole('group', { name: /^Criterion \d+$/ })).toHaveCount(count);
});

test('an organiser sets the fees, which are kept as typed', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', OPEN_CONFERENCE);
  await page.getByRole('tab', { name: 'Fees' }).click();
  await expect(page).toHaveURL(/section=fees/);
  const save = page.getByRole('button', { name: 'Save fees' });
  const early = page.getByLabel('Regular, early price');
  const before = await early.inputValue();
  await expect(early).toBeDisabled();
  await unlock(page, 'registration fees');
  await expect(save).toBeDisabled();
  await early.fill('abc');
  await expect(page.getByText(/Regular, early price: enter an amount/)).toBeVisible();
  await expect(save).toBeDisabled();
  const next = before === '95.50' ? '96.50' : '95.50';
  await early.fill(next);
  await expect(page.getByText('Unsaved fee preview')).toBeVisible();
  await save.click();
  await expect(page.getByText(/The fees are saved\./)).toBeVisible();

  // Still there after a reload, with the dates that live under Dates and phases untouched.
  await page.reload();
  await expect(page.getByLabel('Regular, early price')).toHaveValue(next);
  await page.getByRole('tab', { name: 'Dates and phases' }).click();
  await expect(page.getByLabel('Last moment to register and pay')).not.toHaveValue('');

  // Put the fee back.
  await page.getByRole('tab', { name: 'Fees' }).click();
  await unlock(page, 'registration fees');
  await page.getByLabel('Regular, early price').fill(before);
  await page.getByRole('button', { name: 'Save fees' }).click();
  await expect(page.getByText(/The fees are saved\./)).toBeVisible();
});

test('an organiser renames the track, and adds and removes one while several are allowed', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', OPEN_CONFERENCE);

  // With one track there is nothing to add or remove until the feature is on.
  await page.getByRole('tab', { name: 'Tracks' }).click();
  await expect(page.getByText('A conference keeps at least one track.')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await expect(page.getByRole('heading', { name: 'Add a track' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Features' }).click();
  await unlock(page, 'features');
  await page.getByLabel('Multiple tracks', { exact: true }).click();
  await expect(page.getByText('Multiple tracks is on.')).toBeVisible();
  await page.getByRole('tab', { name: 'Tracks' }).click();
  // Adding, changing and removing a track all wait for the pencil.
  await expect(page.getByRole('heading', { name: 'Add a track' })).toHaveCount(0);
  await unlock(page, 'tracks');

  const name = `Short papers ${stamp()}`;
  const add = page.locator('section', { has: page.getByRole('heading', { name: 'Add a track' }) });
  await page.setViewportSize({ width: 375, height: 812 });
  await add.getByLabel('Name').fill('A'.repeat(255));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1360, height: 920 });
  await add.getByLabel('Name').fill(name);
  await add.getByRole('button', { name: 'Add track' }).click();
  await expect(page.getByText(`“${name}” is added.`, { exact: false })).toBeVisible();

  await add.getByLabel('Name').fill(name);
  await expect(add.getByRole('button', { name: 'Add track' })).toBeDisabled();
  await add.getByLabel('Name').fill('');
  // Rename it.
  await page.getByRole('button', { name: `Change ${name}` }).click();
  const renamed = `${name} (renamed)`;
  const list = page.locator('section', {
    has: page.getByRole('heading', { name: 'Tracks', exact: true }),
  });
  await list.getByLabel('Name').fill(renamed);
  await list.getByRole('button', { name: 'Save track' }).click();
  await expect(page.getByText('The track is saved.')).toBeVisible();

  // Removing warns first.
  await page.getByRole('button', { name: `Remove ${renamed}` }).click();
  const confirm = page.getByRole('dialog', { name: `Remove “${renamed}”?` });
  await confirm.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: `Remove ${renamed}` }).click();
  await confirm.getByRole('button', { name: 'Remove the track' }).click();
  await expect(page.getByText(`“${renamed}” is removed.`)).toBeVisible();

  // Leave the conference with one track, as it was.
  await page.getByRole('tab', { name: 'Features' }).click();
  await unlock(page, 'features');
  await page.getByLabel('Multiple tracks', { exact: true }).click();
  await expect(page.getByText('Multiple tracks is off.')).toBeVisible();
});

test('the conference slug and icons follow the workspace theme', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', WORKSHOP);
  const menu = page.locator('#workspace-menu');
  await expect(menu.getByRole('link', { name: /EXAMPLE-WORKSHOP/ })).toBeVisible();
  await expect(page.locator('link[rel="icon"][href="/fresi-light.png"]')).toHaveCount(1);
  const mode = menu.getByRole('switch', { name: 'Dark mode' });
  const original = await mode.getAttribute('aria-checked');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const dark of [original !== 'true', original === 'true']) {
    await mode.press('Space');
    await expect(mode).toHaveAttribute('aria-checked', String(dark));
    await expect(menu.locator('img:visible').first()).toHaveAttribute(
      'src',
      dark ? /fresi-dark/ : /fresi-light/,
    );
    await expect(page.locator('html')).not.toHaveAttribute('data-mode-reveal', '');
  }
  await page.context().close();
});

test('an organiser changes the look, which everyone in the conference then sees', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', WORKSHOP);
  await page.getByRole('tab', { name: 'Appearance' }).click();
  await expect(page).toHaveURL(/section=look/);
  // The conference's frame, which carries the look for every screen inside it.
  const frame = page.locator('div[data-style][data-theme]').first();
  const save = page.getByRole('button', { name: 'Save the appearance' });
  await expect(page.getByRole('radio', { name: 'Slate' })).toBeDisabled();
  await unlock(page, 'style and theme');
  // A run that stopped half way may have left another look saved.
  if (!(await page.getByRole('radio', { name: 'Sage', exact: true }).isChecked())) {
    await page.getByRole('radio', { name: 'Sage', exact: true }).check();
    await save.click();
    await expect(frame).toHaveAttribute('data-theme', 'sage');
    await unlock(page, 'style and theme');
  }
  await expect(save).toBeDisabled();

  // The preview follows the choice before anything is saved.
  await page.getByRole('radio', { name: 'Slate' }).check();
  const preview = page.getByLabel('Preview of Slate');
  await expect(preview).toHaveAttribute('data-style', 'ink');
  await expect(frame).not.toHaveAttribute('data-theme', 'slate');

  // A colour that is not one is refused.
  await page.getByLabel('Colour (optional)').fill('teal');
  await expect(page.getByText(/Use a colour like #/)).toBeVisible();
  await expect(save).toBeDisabled();
  await page
    .getByRole('button', { name: /^Try #/ })
    .first()
    .click();
  await save.click();
  await expect(
    page.getByText('The appearance is saved. Everyone in the conference sees it.'),
  ).toBeVisible();
  await expect(frame).toHaveAttribute('data-theme', 'slate');
  await expect(frame).toHaveAttribute('data-style', 'ink');
  // Reopen the navigation at phone width, where the hidden menu had no measured height.
  const originalSize = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 812 });
  const drawer = page.getByRole('button', { name: 'Conference menu' });
  await drawer.click();
  const current = page.locator('#workspace-menu nav a[aria-current="page"]');
  await expect(current).toHaveText('Settings');
  await expect(current).toHaveCSS('background-color', 'rgb(15, 110, 110)');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeFocused();
  await page.setViewportSize(originalSize);

  // Back to how it was.
  await unlock(page, 'style and theme');
  await page.getByRole('radio', { name: 'Sage', exact: true }).check();
  await page.getByRole('button', { name: "Use the theme's colour" }).click();
  await page.getByRole('button', { name: 'Save the appearance' }).click();
  await expect(frame).toHaveAttribute('data-theme', 'sage');
});

test('an organiser connects a bot, sees its key once, and finds it all in the audit log', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Settings', WORKSHOP);

  // Integrations has a section only while the feature is on.
  await page.getByRole('tab', { name: 'Features' }).click();
  await unlock(page, 'features');
  // A run that stopped half way may have left the feature on.
  if (await page.getByLabel('Integrations', { exact: true }).isChecked()) {
    await page.getByLabel('Integrations', { exact: true }).click();
    await expect(page.getByText('Integrations is off.')).toBeVisible();
  }
  await expect(page.getByRole('tab', { name: 'Integrations' })).toHaveCount(0);
  await page.getByLabel('Integrations', { exact: true }).click();
  await expect(page.getByText('Integrations is on.')).toBeVisible();
  await page.getByRole('tab', { name: 'Integrations' }).click();

  const checkWidth = async () =>
    expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  await checkWidth();
  // A permission brings what it depends on.
  const name = `Programme bot ${stamp()}`;
  await page.getByRole('button', { name: 'Connect a bot' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Assign papers to reviewers, with a date').check();
  await expect(page.getByLabel('Read who reviews which paper, and the dates')).toBeChecked();
  await expect(page.getByLabel('Read reviewers’ workload, without names')).toBeChecked();
  await page.setViewportSize({ width: 375, height: 812 });
  await checkWidth();
  await page.setViewportSize({ width: 1360, height: 920 });
  await page.getByRole('button', { name: 'Add the integration' }).click();
  await expect(page.getByText(`“${name}” is added. Make a key to connect it.`)).toBeVisible();

  // The key is shown once.
  const panel = page.getByRole('dialog', { name });
  await panel.getByRole('button', { name: 'Change permissions' }).click();
  await expect(panel.getByRole('button', { name: 'Save permissions' })).toBeDisabled();
  await panel.getByLabel('Read who reviews which paper, and the dates').uncheck();
  await expect(panel.getByLabel('Assign papers to reviewers, with a date')).not.toBeChecked();
  await panel.getByRole('button', { name: 'Save permissions' }).click();
  await expect(panel.getByText('The permissions are saved.')).toBeVisible();
  await panel.getByRole('button', { name: 'Make a key' }).click();
  await panel.getByLabel('Days it works').fill('91');
  await expect(panel.getByRole('button', { name: 'Make the key' })).toBeDisabled();
  await panel.getByLabel('Days it works').fill('30');
  await panel.getByRole('button', { name: 'Make the key' }).click();
  await expect(panel.getByText('Copy the key now. It is shown only this once.')).toBeVisible();
  const key = panel.getByLabel('One-time key', { exact: true });
  await expect(key).toHaveAttribute('type', 'password');
  expect(await key.evaluate((el) => (el as HTMLInputElement).value.startsWith('ocbot_v1.'))).toBe(
    true,
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('Blocked')) },
      configurable: true,
    }),
  );
  await panel.getByRole('button', { name: 'Copy the key' }).click();
  await expect(panel.getByText(/Clipboard unavailable/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Keep it open' }).click();
  await panel.getByRole('button', { name: 'I have saved it' }).click();
  await expect(key).toHaveCount(0);
  await expect(panel.getByText('Bot key')).toBeVisible();

  await panel.getByRole('button', { name: 'Revoke the key Bot key' }).click();
  await page
    .getByRole('dialog', { name: 'Revoke the key “Bot key”?' })
    .getByRole('button', { name: 'Revoke the key', exact: true })
    .click();
  await expect(panel.getByText('Revoked', { exact: true })).toBeVisible();
  // Pausing stops new keys; removing asks first.
  await panel.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText(/It is paused\./)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Make a key' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Remove' }).click();
  const confirm = page.getByRole('dialog', { name: `Remove “${name}”?` });
  await confirm.getByRole('button', { name: 'Remove the integration' }).click();
  await expect(page.getByText(`“${name}” is removed`, { exact: false })).toBeVisible();

  // The sheet covers the page, so it is closed before going on behind it.
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('searchbox', { name: 'Search integrations' }).fill(name);
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Removed');
  // The audit log has each step, with who did it.
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.getByRole('row', { name: /Integration revoked/ }).first()).toContainText(
    'By Omar Haddad',
  );
  await page.getByRole('searchbox', { name: 'Search audit log' }).fill('Integration key issued');
  const older = page.getByRole('button', { name: 'Load older events' });
  if (await older.isVisible()) {
    await older.click();
    await expect(page.getByText(/of 50 loaded events/)).toHaveCount(0);
  }
  await expect(page.getByRole('row', { name: /Integration revoked/ })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await checkWidth();
  await page.setViewportSize({ width: 1360, height: 920 });
  await page
    .getByRole('row', { name: /Integration key issued/ })
    .first()
    .getByRole('button')
    .click();
  await expect(page.getByRole('dialog', { name: 'Integration key issued' })).toContainText(
    'By Omar Haddad',
  );

  // Exercise a long change and a nested credential using a synthetic audit record.
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.route('**/audit-logs?*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data[0] = {
      ...json.data[0],
      action: 'integration.test_change',
      diff: {
        notes: 'Long change '.repeat(80) + 'End of change',
        metadata: { apiKey: 'example-only' },
      },
    };
    await route.fulfill({ response, json });
  });
  await page.reload();
  await page
    .getByRole('row', { name: /Integration test change/ })
    .getByRole('button')
    .click();
  const event = page.getByRole('dialog', { name: 'Integration test change' });
  await event.getByText(/Show full value/).click();
  await expect(event.getByText(/End of change/)).toBeVisible();
  await expect(event).not.toContainText('example-only');
  // Leave the feature off, as it was.
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('tab', { name: 'Features' }).click();
  await unlock(page, 'features');
  await page.getByLabel('Integrations', { exact: true }).click();
  await expect(page.getByText('Integrations is off.')).toBeVisible();
});

test('an organiser rewords an email in plain text, sees it as it will read, and goes back to the standard wording', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await openMenu(page, 'Messages', OPEN_CONFERENCE);
  await page.getByRole('button', { name: 'Email templates' }).click();
  await expect(page).toHaveURL(/view=templates/);

  // Choosing an email opens the template maker for it.
  const name = 'Review: thank you';
  const row = page.getByRole('row', { name: new RegExp(name) });
  await row.getByRole('button', { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(/template=review\.thank_you/);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  const opening = page.getByLabel('Opening text');
  await expect(opening).not.toHaveValue('');
  // A run that stopped half way may have left our own wording in place.
  const back = page.getByRole('button', { name: 'Go back to the standard wording' });
  if (await back.isVisible()) {
    await back.click();
    await page.getByRole('button', { name: 'Use the standard wording' }).click();
    await expect(page.getByText('The standard wording is in use')).toBeVisible();
  }
  const save = page.getByRole('button', { name: 'Save as our wording' });
  await expect(save).toBeDisabled();
  // No HTML is shown anywhere in the text to edit.
  expect(await opening.inputValue()).not.toMatch(/<[a-z/]/i);

  // A name the email cannot fill in is caught before saving.
  await opening.fill('Dear {{reviewerNam}},');
  await expect(page.getByText(/This email cannot fill in \{\{reviewerNam\}\}/)).toBeVisible();
  await expect(save).toBeDisabled();

  // Plain paragraphs, and a name put in from its button where the cursor is.
  await opening.fill('Dear {{reviewerName}},\n\nThank you for your careful review.');
  const subject = page.getByLabel('Subject');
  await subject.fill('With thanks: ');
  await page.getByRole('button', { name: 'Paper title', exact: true }).click();
  await expect(subject).toHaveValue('With thanks: {{paperTitle}}');

  await expect(subject).toBeFocused();
  await page.getByRole('button', { name: 'Reset draft' }).click();
  await page.getByRole('dialog').getByText('Cancel', { exact: true }).click();
  await expect(subject).toHaveValue('With thanks: {{paperTitle}}');

  // The finished email is drawn beside the text, with sample values.
  const email = page.frameLocator('iframe[title="Preview of the email"]');
  await expect(email.getByText('Thank you for your careful review.')).toBeVisible();
  await expect(email.getByText('Dear [reviewer name],')).toBeVisible();
  await expect(page.getByText('With thanks: [paper title]')).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1360, height: 920 });
  await save.click();
  const confirm = page.getByRole('dialog', { name: `Use this wording for “${name}”?` });
  await expect(confirm.getByText(/every other conference of your organisation/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Use this wording' }).click();
  await expect(page.getByText('Your wording is saved and is used from now on.')).toBeVisible();
  await expect(page.getByText('Your own wording is in use')).toBeVisible();

  // It is there to edit again, as typed, and the list says whose wording is used.
  await page.reload();
  await expect(page.getByLabel('Opening text')).toHaveValue(
    'Dear {{reviewerName}},\n\nThank you for your careful review.',
  );
  await page.getByRole('button', { name: 'Back to all emails' }).click();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Your own');

  // Back to the standard wording.
  await page
    .getByRole('row', { name: new RegExp(name) })
    .getByRole('button', { name: new RegExp(name) })
    .click();
  await page.getByRole('button', { name: 'Go back to the standard wording' }).click();
  await page.getByRole('button', { name: 'Use the standard wording' }).click();
  await expect(page.getByText('The standard wording is in use')).toBeVisible();
  await expect(page.getByLabel('Subject')).not.toHaveValue('With thanks: {{paperTitle}}');
});

test('an organiser sends an outreach campaign from a list, after reading it', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  // Outreach has a view under Messages only while the feature is on.
  await openMenu(page, 'Settings', OPEN_CONFERENCE);
  await page.getByRole('tab', { name: 'Features' }).click();
  const feature = page.getByLabel('Outreach campaigns', { exact: true });
  await expect(feature).toBeVisible();
  if (!(await feature.isChecked())) {
    await unlock(page, 'features');
    await feature.click();
    await expect(page.getByText('Outreach campaigns is on.')).toBeVisible();
  }
  await page
    .getByRole('navigation', { name: 'Conference' })
    .getByRole('link', { name: 'Messages' })
    .click();
  await page.getByRole('button', { name: 'Outreach' }).click();
  await expect(page).toHaveURL(/view=outreach/);

  const name = `Call for papers ${stamp()}`;
  await page.getByRole('button', { name: 'Start a campaign' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Start the campaign' }).click();
  const panel = page.getByRole('dialog', { name });
  await expect(panel.getByText('Nobody is on the list yet.')).toBeVisible();

  // A list with one good row and one without an address.
  const list =
    'name,email,topic,paper\n' +
    `Dr Imani Njoroge,e2e-outreach-${stamp()}@example.org,river sensors,Low-cost gauges\n` +
    'No Address,,tides,Something\n';
  await panel
    .locator('input[type="file"]')
    .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(list) });
  await expect(page.getByText(/1 person is on the list\. 1 row was left out/)).toBeVisible();
  await expect(panel.getByText(/Row 3/)).toBeVisible();

  await panel
    .locator('input[type="file"]')
    .setInputFiles({ name: 'replacement.csv', mimeType: 'text/csv', buffer: Buffer.from(list) });
  await page.getByRole('button', { name: 'Keep current list' }).click();
  await expect(panel.getByText(/Row 3/)).toBeVisible();
  await page.route('**/outreach/campaigns/*/preview*', (route) => route.abort(), { times: 1 });
  // The wording, then the email as the first person gets it.
  await panel.getByRole('radio', { name: /fits this kind of campaign/ }).click();
  await expect(panel.getByRole('button', { name: 'Retry preview' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Send the campaign' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Retry preview' }).click();
  await expect(panel.getByText('3. How it reads')).toBeVisible();
  await expect(panel.getByText(/As Dr Imani Njoroge will get it/)).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1360, height: 920 });
  // Sending needs a tick as well as the button.
  await panel.getByRole('button', { name: 'Send the campaign' }).click();
  const confirm = page.getByRole('dialog', { name: `Send “${name}” to 1 person?` });
  const send = confirm.getByRole('button', { name: 'Send to 1' });
  await expect(send).toBeDisabled();
  await expect(confirm.getByText(/Excluded rows/)).toBeVisible();
  const logOnly = await confirm.getByText('Log only. No email will be delivered.').isVisible();
  await confirm.getByLabel(/I have checked the list and the wording/).check();
  await send.click();
  await expect(
    page.getByText(
      logOnly ? `“${name}” is queued for logging.` : `“${name}” is being sent to 1 person.`,
      { exact: false },
    ),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText(
    /Sending|Sent|Failed/,
  );
});

test('an admin of the organisation creates a conference and keeps the organisation profile', async ({
  browser,
}) => {
  // The demo admin, not the organiser: only an organisation's admin may do this.
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInWithCode(page, 'admin@example.org', demoPassword!);

  // The organisation's profile.
  await page.getByRole('link', { name: 'Organisation', exact: true }).click();
  // The first visit to a page can take a while on a development server.
  await page.waitForURL(/\/organisation$/, { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Organisation', level: 1 })).toBeVisible();
  const sender = page.getByLabel('Organisation email sender name (optional)');
  const original = await sender.inputValue();
  await sender.fill('Draft sender');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(sender).toHaveValue(original);
  await expect(page.getByRole('button', { name: 'Save the organisation' })).toBeDisabled();
  const senderName = `Conference office ${stamp()}`;
  await type(sender, senderName);
  await page.getByRole('button', { name: 'Save the organisation' }).click();
  await expect(page.getByText('The organisation is saved.')).toBeVisible();
  await page.reload();
  await expect(sender).toHaveValue(senderName);
  await expect(page.getByText(/Contact platform support/)).toBeVisible();

  // A new conference, which lands on its settings with submissions not open yet.
  await page.goto('/');
  await page.getByRole('link', { name: 'Create a conference' }).click();
  await page.waitForURL(/\/conferences\/new$/, { timeout: 60_000 });
  const name = `Meeting on Lake Data ${stamp()}`;
  await page.getByLabel('Name of the conference').fill(name);
  await expect(page.getByLabel('Short name')).toHaveValue(/^meeting-on-lake-data-/);
  await page.getByRole('button', { name: 'Create the conference' }).click();
  await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}\/settings/);
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  const submissions = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Submissions', exact: true, level: 2 }),
  });
  await expect(submissions.getByText('Not open yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open submissions' })).toBeVisible();
  await context.close();
});

test('someone who is not an admin of an organisation is not offered either', async ({
  browser,
}) => {
  const page = await asOrganiser(browser);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create a conference' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Organisation', exact: true })).toHaveCount(0);
});

test('an organiser checks reserved refunds and an unavailable invoice', async ({ browser }) => {
  const page = await asOrganiser(browser);
  await page.route('**/papers/*/registration', (route) =>
    route.fulfill({
      json: {
        payments: [
          { id: 'one', kind: 'INITIAL', status: 'CAPTURED', amountMinor: 25000 },
          { id: 'two', kind: 'REFUND', status: 'CREATED', amountMinor: 5000 },
        ].map((p) => ({
          ...p,
          currency: 'USD',
          provider: 'Demo',
          createdAt: new Date().toISOString(),
        })),
        invoice: null,
      },
    }),
  );
  await page.route('**/registrations?*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    await route.fulfill({
      json: {
        ...json,
        data: json.data.map((row: object) => ({
          ...row,
          status: 'PAID',
          amountDueMinor: 25000,
          currency: 'USD',
        })),
      },
    });
  });
  await openMenu(page, 'Registration', WORKSHOP);
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  await expect(page.getByText('Invoice unavailable')).toBeVisible();
  await page.getByRole('button', { name: 'Check invoice' }).click();
  await page.getByRole('button', { name: 'Refund a payment' }).click();
  const dialog = page.getByRole('dialog', { name: 'Refund this registration?' });
  const input = dialog.getByLabel(/^Amount in/);
  await expect(input).toHaveValue('200.00');
  await dialog.getByLabel('Why are you refunding it?').fill('Duplicate payment');
  for (const invalid of ['200.01', '0.001', '1e2']) {
    await input.fill(invalid);
    await expect(dialog.getByRole('button', { name: /^Refund/ })).toBeDisabled();
  }
  await input.fill('75');
  await expect(dialog.getByRole('button', { name: /^Refund/ })).toBeEnabled();
  await dialog.getByText('Cancel', { exact: true }).click();
});
