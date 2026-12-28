import { expect, test } from '../support/public-test';

test('shows the about page', async ({ page }) => {
  await page.goto('/about');
  await expect(
    page
      .locator('[data-test*=about-entry-title]')
      .filter({ hasText: 'Notes and bookmarks for developers' })
      .first()
  ).toBeVisible();
});
