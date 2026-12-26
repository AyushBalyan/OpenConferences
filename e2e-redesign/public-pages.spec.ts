import { test, expect } from '@playwright/test';

for (const width of [320, 1360]) {
  test('public document navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    for (const [path, id] of [
      ['privacy', 'use'],
      ['terms', 'participants'],
    ] as const) {
      await page.goto('/' + path);
      const contents = page.getByRole('navigation', { name: 'Contents' });
      if (width === 320) await contents.locator('summary').click();
      const link = contents.locator('a[href="#' + id + '"]');
      await link.click();
      await expect(page).toHaveURL(new RegExp('/' + path + '#' + id + '$'));
      await expect(link).toHaveAttribute('aria-current', 'location');
      await expect(page.locator('#' + id + ' h2')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.getByRole('link', { name: /Back to top/ }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    }
    await page.getByRole('navigation', { name: 'Explore' }).getByText('FAQ').click();
    await expect(page.locator('#faq')).toBeInViewport();
  });
}

test('the tour cycles in view and respects manual selection and reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/welcome');
  const demo = page.getByRole('region', { name: 'Interactive conference demo' });
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.getByRole('button', { name: 'Submissions', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 12000 },
  );
  await demo.getByRole('button', { name: 'Pause preview' }).click();
  await demo.getByRole('button', { name: 'Play preview' }).click();
  await demo.getByRole('button', { name: 'Reviews', exact: true }).click();
  await expect(demo.getByRole('button', { name: 'Play preview' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(demo.getByRole('button', { name: 'Play preview' })).toBeVisible();
  await expect(demo.getByRole('button', { name: 'Overview', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
