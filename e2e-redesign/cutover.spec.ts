import { expect, test } from '@playwright/test';

const id = '00000000-0000-4000-8000-000000000001';

test('published links retain their destination after cutover', async ({ request }) => {
  for (const [from, to] of [
    ['/join/author?token=' + id, '/submit/' + id],
    [
      '/dashboard/conferences/' + id + '/submissions/' + id + '?section=registration',
      '/c/' + id + '/papers/' + id + '?section=registration',
    ],
    ['/dashboard/conferences/' + id + '/reviews/my-assignments', '/c/' + id + '/my-reviews'],
    ['/sign-in?reviewerInvite=' + id, '/invitation?invitationToken=' + id],
  ] as const) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const target = new URL(response.headers()['location']!, response.url());
    expect(target.pathname + target.search).toBe(to);
  }
});

test('organiser confirms completion and archive separately', async ({ page }) => {
  let status = 'CFP_OPEN';
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const conference = {
      id,
      name: 'Test conference',
      slug: 'example',
      status,
      myRoles: ['ORGANIZER'],
      modules: {},
      appearance: {},
      blindingMode: 'DOUBLE',
      timeZone: 'UTC',
    };
    if (path.endsWith('/status') && req.method() === 'PATCH') {
      status = req.postDataJSON().status;
      return route.fulfill({ json: { ...conference, status } });
    }
    if (path.endsWith('/auth/me'))
      return route.fulfill({
        json: { id, name: 'Test Organiser', email: 'organiser@example.org', hasPassword: true },
      });
    if (path.endsWith('/conferences/' + id)) return route.fulfill({ json: conference });
    if (path.endsWith('/phases')) return route.fulfill({ json: { version: 1, phases: [] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/c/' + id + '/settings');
  const complete = page.getByRole('button', { name: 'Mark as complete' });
  await complete.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(status).toBe('CFP_OPEN');
  await complete.click();
  await dialog.getByRole('button', { name: 'Mark as complete' }).click();
  await expect(complete).toHaveCount(0);
  expect(status).toBe('COMPLETED');
  await page.getByRole('button', { name: 'Archive conference' }).click();
  await dialog.getByRole('button', { name: 'Archive conference' }).click();
  await expect(page.getByRole('button', { name: 'Archive conference' })).toHaveCount(0);
  expect(status).toBe('ARCHIVED');
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();
});
