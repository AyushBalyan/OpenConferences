import { expect, test, type Page } from '@playwright/test';

async function signedIn(page: Page) {
  await page.route('**/me/reviewer-invitations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      json: {
        id: 'sample',
        name: 'Maya Patel',
        email: 'maya@example.org',
        affiliation: '',
        hasPassword: true,
      },
    }),
  );
}

test('the unavailable page offers a way home at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/no-such-conference-page');
  await expect(page.getByRole('heading', { name: "This page isn't here" })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('confirmation returns focus on Escape and Cancel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/design');
  const trigger = page.getByRole('button', { name: 'Release reviewer', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Take J. Pereira off this paper?' });
  await page.getByLabel('Theme', { exact: true }).selectOption('sage');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
});

test('a failed dashboard retries and a search can be cleared', async ({ page }) => {
  await signedIn(page);
  let unavailable = true;
  await page.route('**/me/dashboard', (route) => {
    if (unavailable)
      return route.fulfill({
        status: 503,
        json: { detail: 'The conference list is temporarily unavailable.' },
      });
    return route.fulfill({
      json: {
        organizerConferences: [
          {
            id: '728212ce-7e70-4117-9146-ab86cc4a1f54',
            name: 'Coastal Data Symposium',
            myRoles: ['ORGANIZER'],
          },
        ],
        authorConferences: [],
        reviewerConferences: [],
        authoredPapers: [],
        reviewerAssignments: [],
        canCreateConference: false,
      },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('alert').filter({ hasText: 'temporarily unavailable' }),
  ).toBeVisible();
  await expect(page.getByText('No conferences yet')).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  const search = page.getByRole('searchbox', { name: 'Search conferences' });
  await search.fill('unknown');
  await expect(page.getByText('No matching conferences')).toBeVisible();
  await page.getByRole('button', { name: 'Show all conferences' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'Coastal Data Symposium' })).toBeVisible();
});

test('a session ending during a read preserves the return address', async ({ page }) => {
  await signedIn(page);
  await page.route('**/me/dashboard', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/?view=conferences#list');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
    'href',
    '/account/sign-in?next=' + encodeURIComponent('/?view=conferences#list'),
  );
});

test('a restricted conference provides an exit without retrying', async ({ page }) => {
  await signedIn(page);
  const path = '/conferences/728212ce-7e70-4117-9146-ab86cc4a1f54';
  await page.route('**' + path, (route) => route.fulfill({ status: 403, json: {} }));
  await page.goto('/c/728212ce-7e70-4117-9146-ab86cc4a1f54/submissions');
  await expect(page.getByText('Access restricted')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});
test('full-page failure and recovery at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signedIn(page);
  const id = '728212ce-7e70-4117-9146-ab86cc4a1f54';
  let status = 503;
  await page.route('**/conferences/' + id, (route) =>
    route.fulfill({ status, json: { detail: 'Check your connection and try again.' } }),
  );
  await page.goto('/c/' + id + '/reviews');
  await expect(page.getByRole('heading', { name: /couldn’t load/ })).toBeVisible();
  status = 403;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 720 });
});
test('narrow confirmation and skeleton with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/design');
  await page.getByLabel('Theme', { exact: true }).selectOption('sagenight');
  const chart = page.getByRole('status', { name: 'Loading the overview' });
  await expect(chart).toBeVisible();
  expect(
    await chart.evaluate((node) =>
      Array.from(node.querySelectorAll('*')).every(
        (el) => getComputedStyle(el).animationName === 'none',
      ),
    ),
  ).toBeTruthy();
  await page.getByRole('button', { name: 'Release reviewer', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBeTruthy();
});

for (const width of [320, 390, 768, 1024]) {
  test('responsive lists and navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/design');
    const row = page.getByRole('button', { name: /Sediment plumes/ });
    await row.scrollIntoViewIfNeeded();
    const table = page.getByRole('table', { name: 'Papers that need reviewers' });
    expect(
      await table.evaluate((el) => el.scrollWidth - el.parentElement!.clientWidth),
    ).toBeLessThanOrEqual(1);
    await row.click();
    const panel = page.getByRole('dialog', { name: /Sediment plumes/ });
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    if (width <= 390)
      await expect
        .poll(() => panel.evaluate((el) => Math.round(el.getBoundingClientRect().bottom)))
        .toBe(740);
    await page.keyboard.press('Escape');
    await expect(row).toBeFocused();
    await signedIn(page);
    await page.route('**/me/dashboard', (route) =>
      route.fulfill({
        json: {
          organizerConferences: [],
          authorConferences: [],
          reviewerConferences: [],
          authoredPapers: [],
          reviewerAssignments: [],
          canCreateConference: false,
        },
      }),
    );
    await page.goto('/');
    const menu = page.getByRole('button', { name: 'Workspace menu' });
    if (width <= 800) await menu.click();
    const side = page.locator('#workspace-menu');
    await expect(side).toBeVisible();
    expect(await side.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (width <= 800) {
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await expect(side).toBeHidden();
    }
  });
}

test('keyboard access at the layout size of a 1280 by 800 display at 200% zoom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/design');
  const pending = page.getByRole('tab', { name: 'Pending' });
  await pending.focus();
  await page.keyboard.press('ArrowRight');
  const recorded = page.getByRole('tab', { name: 'Recorded' });
  await expect(recorded).toBeFocused();
  await expect(recorded).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(pending).toBeFocused();
  const row = page.getByRole('button', { name: /Sediment plumes/ });
  await row.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: /Sediment plumes/ });
  await expect(sheet).toBeFocused();
  await expect(sheet).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Tab');
  await expect(sheet.getByRole('button', { name: 'Close details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
});

test('drawer and account disclosure close one level at a time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await signedIn(page);
  await page.route('**/me/dashboard', (route) =>
    route.fulfill({ status: 503, json: { detail: 'Offline' } }),
  );
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Workspace menu' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const account = page.getByRole('button', { name: 'Maya Patel' });
  await account.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Profile and security' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
