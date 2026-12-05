import { expect, test, type Page } from '@playwright/test';

/**
 * A short list of read requests is remembered for 30 seconds, so going back to
 * a tab does not fetch everything again. A save forgets it all.
 */

const id = '00000000-0000-4000-8000-000000000001';
const path = `/dashboard/conferences/${id}`;

async function mockApi(page: Page) {
  const conference = {
    id,
    organizationId: id,
    slug: 'remembered-test',
    name: 'Remembered data test conference',
    status: 'CFP_OPEN',
    blindingMode: 'DOUBLE',
    version: 1,
    myRoles: ['ORGANIZER'],
    cfpOpensAt: '2020-01-01T00:00:00Z',
    cfpClosesAt: '2099-01-01T00:00:00Z',
  };
  // How many times each address of the papers list was fetched.
  const reads = new Map<string, number>();
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    let body: unknown = { data: [], nextCursor: null };
    if (endpoint.endsWith('/get-session'))
      body = {
        session: { id: 'session', token: 'test', userId: id, expiresAt: '2099-01-01T00:00:00Z' },
        user: { id, name: 'Test organizer', email: 'organizer@example.test', emailVerified: true },
      };
    else if (endpoint === '/auth/me')
      body = {
        id,
        name: 'Test organizer',
        email: 'organizer@example.test',
        twoFactorEnabled: true,
      };
    else if (endpoint === '/conferences') body = { data: [conference], nextCursor: null };
    else if (endpoint === `/conferences/${id}`) body = conference;
    else if (endpoint.endsWith('/status')) {
      conference.status = request.postDataJSON().status as string;
      conference.version++;
      body = conference;
    } else if (endpoint.endsWith('/papers')) {
      if (request.method() === 'GET') {
        const address = request.url().split('/api/v1')[1]!;
        reads.set(address, (reads.get(address) ?? 0) + 1);
      }
    } else if (endpoint.includes('/analytics'))
      body = {
        submissions: { total: 0, byStatus: [] },
        reviews: { assigned: 0, completed: 0 },
        registrations: { paid: 0 },
      };
    else if (endpoint.includes('coordination'))
      body = {
        summary: {
          needsReviewers: 0,
          overdueReviews: 0,
          overduePapers: 0,
          readyForDecision: 0,
          pendingInvitations: 0,
        },
        deadlines: { reviewDueAt: null, rebuttalDueAt: null },
        data: [],
      };
    else if (endpoint.endsWith('/author-join-link'))
      body = { token: id, url: 'http://localhost:3007/join/author?token=' + id };
    else if (endpoint.includes('inbox')) body = { data: [], nextCursor: null, unreadCount: 0 };
    await route.fulfill({ status: 200, json: body });
  });
  return reads;
}

async function openTab(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).first().click();
}

// What the Submissions tab asks for once it knows the person runs the conference.
const LIST = `/conferences/${id}/papers?limit=20`;

test('going back to a tab within 30 seconds does not fetch its list again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const reads = await mockApi(page);
  await page.goto(`${path}/submissions`);
  await expect.poll(() => reads.get(LIST)).toBe(1);

  await openTab(page, 'Overview');
  await expect(page.getByRole('button', { name: 'Close CFP', exact: true })).toBeVisible();
  await openTab(page, 'All submissions');
  await expect(page).toHaveURL(/\/submissions$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Long enough for a request to have been sent, had one been made.
  await page.waitForTimeout(500);
  expect(
    [...reads.values()].every((count) => count === 1),
    JSON.stringify([...reads]),
  ).toBe(true);
});

test('a save forgets what was remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const reads = await mockApi(page);
  await page.goto(`${path}/submissions`);
  await expect.poll(() => reads.get(LIST)).toBe(1);

  await openTab(page, 'Overview');
  await page.getByRole('button', { name: 'Close CFP', exact: true }).click();
  await expect(
    page.getByRole('main').getByText('CFP Closed', { exact: true }).first(),
  ).toBeVisible();
  await openTab(page, 'All submissions');
  await expect(page).toHaveURL(/\/submissions$/);
  await expect.poll(() => reads.get(LIST)).toBe(2);
});
