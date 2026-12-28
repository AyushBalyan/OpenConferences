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

for (const [role, multipleTracks] of [
  ['ORGANIZER', true],
  ['CHAIR', true],
  ['CHAIR', false],
] as const) {
  test(role + ' submissions with multiple tracks ' + multipleTracks, async ({ page }) => {
    if (role === 'CHAIR') await page.setViewportSize({ width: 375, height: 812 });
    let trackRequests = 0;
    const papers = ['Robot navigation', 'Robot vision', 'Data modelling', 'Legacy paper'].map(
      (title, index) => ({
        id: paperId + '-' + index,
        title,
        submissionNumber: 'EX-' + index,
        conferenceId: id,
        status: index === 0 ? 'UNDER_REVIEW' : 'SUBMITTED',
        trackId: index === 3 ? 'retired' : tracks[index === 2 ? 0 : 1].id,
        authorships: [{ fullName: 'Alex Green', order: 1 }],
        keywords: [],
        abstract: 'Abstract',
        submittedAt: '2026-10-01T00:00:00Z',
      }),
    );
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path.endsWith('/auth/me'))
        return route.fulfill({ json: { id, name: 'Tester', email: 'tester@example.org' } });
      if (path.endsWith('/me/dashboard'))
        return route.fulfill({
          json: { authorConferences: [], organizerConferences: [], reviewerConferences: [] },
        });
      if (path.endsWith('/conferences/' + id))
        return route.fulfill({
          json: {
            id,
            name: 'Example conference',
            slug: 'example',
            status: 'REVIEWING',
            myRoles: [role],
            modules: { multipleTracks },
          },
        });
      const cursor = url.searchParams.get('cursor');
      if (path.endsWith('/tracks')) {
        trackRequests++;
        return route.fulfill({
          json: cursor
            ? { data: [tracks[1]], nextCursor: null }
            : { data: [tracks[0]], nextCursor: tracks[0].id },
        });
      }
      if (path.endsWith('/papers')) {
        const track = url.searchParams.get('trackId');
        const q = url.searchParams.get('q') ?? '';
        const matches = papers.filter(
          (paper) => (!track || paper.trackId === track) && paper.title.includes(q),
        );
        return route.fulfill({
          json: cursor
            ? { data: matches.slice(1), nextCursor: null }
            : { data: matches.slice(0, 1), nextCursor: matches.length > 1 ? paperId : null },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto('/c/' + id + '/submissions');
    const table = page.getByRole('table');
    await expect(table.getByText('Legacy paper')).toBeVisible();
    const filter = page.getByRole('combobox', { name: 'Filter by track' });
    const column = page.getByRole('columnheader', { name: 'Track', exact: true });
    if (!multipleTracks) {
      await expect(filter).toHaveCount(0);
      await expect(column).toHaveCount(0);
      expect(trackRequests).toBe(0);
      return;
    }
    await expect(column).toHaveCount(1);
    await expect(table.getByText('Previous track removed')).toBeVisible();
    await expect(table.getByText('Data science')).toBeVisible();
    await filter.selectOption(tracks[1].id);
    const queues = page.getByRole('group', { name: 'Show', exact: true });
    await expect(queues.getByRole('button', { name: 'All 2' })).toBeVisible();
    await expect(table.getByText('Data modelling')).toHaveCount(0);
    await expect(table.getByText('Robot vision')).toBeVisible();
    await queues.getByRole('button', { name: 'In review 1' }).click();
    await expect(table.getByText('Robot vision')).toHaveCount(0);
    await expect(table.getByText('Robot navigation')).toBeVisible();
    await page
      .getByRole('searchbox', { name: 'Search by title, number or author' })
      .fill('navigation');
    await expect(queues.getByRole('button', { name: 'All 1' })).toBeVisible();
    await filter.selectOption(tracks[0].id);
    await page.getByRole('button', { name: 'Show all tracks' }).click();
    await expect(table.getByText('Robot navigation')).toBeVisible();
    await expect(filter).toHaveValue('');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
}
