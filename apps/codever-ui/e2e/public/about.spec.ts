import { expect, test } from '../support/public-test';

test('shows the about page', async ({ page }) => {
  await page.goto('/about');
  await expect(
    page
      .locator('[data-test*=about-entry-title]')
      .filter({ hasText: 'Bookmarking for Developers & Co' })
      .first()
  ).toBeVisible();
});
