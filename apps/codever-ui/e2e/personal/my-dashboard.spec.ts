import { join } from 'path';
import { expect, test } from '../support/personal-test';

const fixture = (name: string) => join(__dirname, '..', 'fixtures', name);
const bookmarksOrderedBy = (orderBy: string) => (url: URL) =>
  /\/api\/personal\/users\/[^/]+\/bookmarks$/.test(url.pathname) &&
  url.searchParams.get('orderBy') === orderBy;

test.describe('Dashboard personal page', () => {
  test.describe('My Bookmarks page', () => {
    test.beforeEach(async ({ page }) => {
      await page.route(bookmarksOrderedBy('LAST_CREATED'), (route) =>
        route.fulfill({
          path: fixture('dashboard-my-bookmarks-latest-created.json'),
        })
      );
      await page.route(bookmarksOrderedBy('MOST_USED'), (route) =>
        route.fulfill({
          path: fixture('dashboard-my-bookmarks-most-visited.json'),
        })
      );
      await page.goto('/dashboard/bookmarks');
    });

    test('sorts via the button group', async ({ page }) => {
      const latest = page.locator(
        '[data-test*=bookmarks-sorting-btn-group-btn-latest]'
      );
      const mostVisited = page.locator(
        '[data-test*=bookmarks-sorting-btn-group-btn-most-visited]'
      );
      const bookmarks = page
        .getByTestId('bookmarks-list-wrapper')
        .getByTestId('bookmark-list-element');

      await expect(latest).toContainClass('btn-secondary');
      await expect(mostVisited).toContainClass('btn-outline-secondary');
      await expect(bookmarks).toHaveCount(2);

      await mostVisited.click();

      await expect(latest).toContainClass('btn-outline-secondary');
      await expect(mostVisited).toContainClass('btn-secondary');
      await expect(bookmarks).toHaveCount(1);
    });

    test('filters bookmarks via the input filter', async ({ page }) => {
      const bookmarks = page
        .getByTestId('bookmarks-list-wrapper')
        .getByTestId('bookmark-list-element');
      await expect(bookmarks).toHaveCount(2);

      const filter = page.locator(
        '[data-test*=bookmarks-search-results-input-filter]'
      );
      await filter.pressSequentially('codever');
      await filter.press('Enter');

      await expect(bookmarks).toHaveCount(1);
    });
  });

  test('redirects exact legacy roots without intercepting nested actions', async ({
    page,
  }) => {
    await page.goto('/my-bookmarks');
    await expect(page).toHaveURL('/dashboard/bookmarks');

    await page.goto('/my-notes');
    await expect(page).toHaveURL('/dashboard/notes');

    await page.goto('/my-bookmarks/new');
    await expect(page.locator('app-save-bookmark-form')).toBeAttached();

    await page.goto('/my-notes/new');
    await expect(page.locator('app-note-editor')).toBeAttached();
  });

  test('shows the overview for old tab URLs and links to the tags page', async ({
    page,
  }) => {
    await page.goto('/dashboard?tab=notes');
    await expect(
      page.locator('h1').filter({ hasText: 'My dashboard' })
    ).toBeVisible();
    await expect(page.locator('app-my-notes')).toHaveCount(0);

    await page.locator('a[href="/dashboard/tags"]').click();
    await expect(page).toHaveURL('/dashboard/tags');
    await expect(page.locator('app-user-tags')).toBeAttached();
  });
});
