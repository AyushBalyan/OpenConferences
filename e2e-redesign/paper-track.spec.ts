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

for (const role of ['CHAIR', 'ORGANIZER', 'AUTHOR', 'REVIEWER']) {
  test(role + ' access to the submitted paper track', async ({ page }) => {
    const retired = role === 'CHAIR';
    if (retired) await page.setViewportSize({ width: 375, height: 812 });
    const paper = {
      id: paperId,
      conferenceId: id,
      submittedById: role === 'AUTHOR' ? id : 'author',
      title: 'Robot navigation',
      abstract: 'Test abstract',
      keywords: [],
      authorships: [],
      status: 'UNDER_REVIEW',
      version: 3,
      trackId: tracks[0].id,
      submittedAt: '2026-10-01T00:00:00Z',
    };
    const writes: unknown[] = [];
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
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
            modules: { multipleTracks: true },
          },
        });
      if (path.endsWith('/tracks'))
        return route.fulfill({ json: { data: retired ? [tracks[1]] : tracks, nextCursor: null } });
      if (path.endsWith('/papers/' + paperId)) return route.fulfill({ json: paper });
      if (path.endsWith('/papers/' + paperId + '/track') && request.method() === 'PATCH') {
        writes.push(request.postDataJSON());
        if (request.postDataJSON().version !== paper.version) {
          return route.fulfill({ status: 409, json: { detail: 'This paper has changed.' } });
        }
        paper.trackId = request.postDataJSON().trackId;
        paper.version++;
        return route.fulfill({ json: { trackId: paper.trackId, version: paper.version } });
      }
      if (path.endsWith('/reviews')) return route.fulfill({ json: { data: [], nextCursor: null } });
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto('/c/' + id + '/papers/' + paperId);
    await expect(page.getByText('Test abstract')).toBeVisible();
    const edit = page.getByRole('button', { name: 'Edit track' });
    const field = page.getByRole('combobox', { name: 'Track' });
    await expect(field).toHaveCount(0);
    if (role === 'AUTHOR' || role === 'REVIEWER') {
      await expect(edit).toHaveCount(0);
      return;
    }
    await expect(
      page.getByText(retired ? 'Previous track removed' : tracks[0].name, { exact: true }),
    ).toBeVisible();
    await edit.click();
    await expect(field).toBeFocused();
    const save = page.getByRole('button', { name: 'Save track' });
    await expect(save).toBeDisabled();
    await field.selectOption(tracks[1].id);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(edit).toBeFocused();
    expect(writes).toEqual([]);
    await edit.click();
    await field.selectOption(tracks[1].id);
    if (role === 'ORGANIZER') {
      paper.version++;
      await save.click();
      await expect(page.getByText('This paper has changed.')).toBeVisible();
      await expect(field).toHaveCount(0);
      expect(writes.pop()).toEqual({ trackId: tracks[1].id, version: 3 });
      await edit.click();
      await field.selectOption(tracks[1].id);
    }
    await save.click();
    await expect(page.getByText('Track updated.')).toBeVisible();
    await expect(field).toHaveCount(0);
    await expect(page.getByText(tracks[1].name, { exact: true })).toBeVisible();
    expect(writes).toEqual([{ trackId: tracks[1].id, version: retired ? 3 : 4 }]);
    await page.reload();
    await expect(page.getByText(tracks[1].name, { exact: true })).toBeVisible();
  });
}
