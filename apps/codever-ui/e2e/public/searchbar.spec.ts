import { expect, test } from '../support/public-test';

test.describe('header search', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('shows the chip panel when the search box is focused', async ({
    page,
  }) => {
    await page.getByRole('combobox').click();
    const panel = page.getByTestId('search-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('search-chip-public')).toBeVisible();

    const paneWidth = await page
      .locator('.search-panel-overlay')
      .evaluate((pane) => pane.clientWidth);
    await expect
      .poll(async () =>
        Math.abs(((await panel.boundingBox())?.width ?? 0) - paneWidth)
      )
      .toBeLessThanOrEqual(1);
  });

  test('opens the panel when typing into the autofocused search box', async ({
    page,
  }) => {
    await expect(page.getByRole('combobox')).toBeFocused();
    await expect(page.getByTestId('search-panel')).toHaveCount(0);
    await page.keyboard.type('react');
    await expect(page.getByTestId('search-panel')).toBeVisible();
    await expect(page.getByTestId('search-chip-public')).toBeVisible();
  });

  test('suggests scopes while typing "in:"', async ({ page }) => {
    await page.getByRole('combobox').pressSequentially('react in:p');
    await expect(page.getByTestId('search-suggestion-pinned')).toBeVisible();
    await expect(page.getByTestId('search-suggestion-history')).toHaveCount(0);
  });

  test('suggests favorites for "in:f"', async ({ page }) => {
    await page.getByRole('combobox').pressSequentially('react in:f');
    await expect(page.getByTestId('search-suggestion-favorites')).toBeVisible();
    await expect(page.getByTestId('search-suggestion-pinned')).toHaveCount(0);
  });

  test('keeps an in: token when Public is tapped', async ({ page }) => {
    const searchBox = page.getByRole('combobox');
    await searchBox.pressSequentially('react in:pinned');
    await page.getByTestId('search-chip-public').click();
    await expect(searchBox).toHaveValue('react in:pinned');
  });

  test('dims the scope chips for anonymous users', async ({ page }) => {
    await page.getByRole('combobox').click();
    const favorites = page.getByTestId('search-chip-favorites');
    await expect(favorites).toContainClass('disabled-look');
    await expect(favorites).toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('header search on small screens', () => {
  test.use({ viewport: { width: 375, height: 700 } });

  test('opens a full-width search sheet', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('search-open-mobile').click();
    await expect(page.getByTestId('search-sheet')).toBeVisible();
    await expect(page.getByTestId('search-panel')).toBeVisible();
    await page.getByTestId('search-close-mobile').click();
    await expect(page.getByTestId('search-sheet')).toBeHidden();
  });
});
