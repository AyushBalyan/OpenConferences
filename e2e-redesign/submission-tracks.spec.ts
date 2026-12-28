import { expect, test } from '@playwright/test';

const id = '10000000-0000-4000-8000-000000000001';
const paperId = '10000000-0000-4000-8000-000000000002';
const tracks = [
  {
    id: '10000000-0000-4000-8000-000000000003',
    name: 'Data science',
    description: 'Data analysis and modelling',
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    name: 'Robotics',
    description: 'Autonomous systems',
  },
] as const;

test('authors choose a track, change it and resume the saved draft', async ({ page }) => {
  let multipleTracks = true;
  let removed = false;
  let draft = { id: paperId, status: 'DRAFT', version: 0, trackId: '' };
  let fail = true;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/me'))
      return route.fulfill({ json: { id, name: 'Author', email: 'author@example.org' } });
    if (url.pathname.endsWith('/me/dashboard'))
      return route.fulfill({
        json: { authorConferences: [], organizerConferences: [], reviewerConferences: [] },
      });
    if (url.pathname.endsWith('/conferences/' + id))
      return route.fulfill({
        json: {
          id,
          name: 'Example conference',
          slug: 'example',
          status: 'CFP_OPEN',
          cfpClosesAt: null,
          myRoles: ['AUTHOR'],
          modules: { multipleTracks },
        },
      });
    if (url.pathname.endsWith('/tracks')) {
      if (removed) return route.fulfill({ json: { data: [tracks[1]], nextCursor: null } });
      if (fail) {
        return route.fulfill({ status: 503, json: {} });
      }
      return route.fulfill({
        json: url.searchParams.has('cursor')
          ? { data: [tracks[1]], nextCursor: null }
          : { data: [tracks[0]], nextCursor: tracks[0].id },
      });
    }
    if (url.pathname.includes('/papers')) {
      if (request.method() !== 'GET')
        draft = { ...draft, ...request.postDataJSON(), version: draft.version + 1 };
      return route.fulfill({ status: request.method() === 'POST' ? 201 : 200, json: draft });
    }
    return route.abort();
  });
  await page.goto('/c/' + id + '/submit');
  const retry = page.getByRole('button', { name: 'Retry loading tracks' });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  const field = page.getByLabel('Track', { exact: true });
  await expect(field).toHaveValue('');
  await page.getByLabel('Title').fill('Robotics paper');
  await page.getByLabel('Abstract').fill('Example abstract');
  await expect(page.getByRole('listitem').filter({ hasText: 'Choose a track' })).toBeVisible();
  await field.selectOption(tracks[1].id);
  await expect(page.getByText('Autonomous systems', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\?paper=/);
  expect(draft.trackId).toBe(tracks[1].id);
  await field.selectOption(tracks[0].id);
  await expect.poll(() => draft.trackId).toBe(tracks[0].id);
  await page.setViewportSize({ width: 390, height: 820 });
  await page.reload();
  await expect(field).toHaveValue(tracks[0].id);
  await expect(page.getByLabel('Title')).toHaveValue('Robotics paper');
  // A removed track must not silently move this draft to the one remaining track.
  removed = true;
  await page.reload();
  await expect(field).toHaveValue('');
  await expect(
    page.getByText('This track is no longer available. Choose another track.'),
  ).toBeVisible();
  await field.selectOption(tracks[1].id);
  await expect.poll(() => draft.trackId).toBe(tracks[1].id);
  multipleTracks = false;
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveValue('Robotics paper');
  await expect(field).toHaveCount(0);
});
