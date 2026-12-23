import { Page } from '@playwright/test';
import { expect, test } from '../support/public-test';

const bookmark = {
  _id: 'b1',
  type: 'bookmark',
  name: 'A public bookmark',
  location: 'https://example.com/public',
  description: '',
  tags: ['testing'],
  public: true,
  userId: 'someone',
  likeCount: 0,
};

/** Answers the public search and collects the parameters of each request. */
const mockPublicSearch = async (page: Page, results: unknown[]) => {
  const searches: URLSearchParams[] = [];
  await page.route('**/api/public/search-results?*', (route) => {
    searches.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: results });
  });
  return searches;
};

test.describe('public search for visitors', () => {
  test('shows results when a search link is opened', async ({ page }) => {
    const searches = await mockPublicSearch(page, [bookmark]);

    await page.goto('/search?q=testing&sd=all-public&page=2&include=any');

    await expect(page.getByText('A public bookmark')).toBeVisible();
    expect(searches[0].get('q')).toBe('testing');
    expect(searches[0].get('page')).toBe('2');
    expect(searches[0].get('include')).toBe('any');
  });

  test('shows results for a search from the search box', async ({ page }) => {
    await mockPublicSearch(page, [bookmark]);

    await page.goto('/');
    await page.getByRole('combobox').fill('testing');
    await page.getByRole('combobox').press('Enter');

    await expect(page).toHaveURL(/\/search\?q=testing/);
    await expect(page.getByText('A public bookmark')).toBeVisible();
  });

  test('says so when nothing is found', async ({ page }) => {
    await mockPublicSearch(page, []);

    await page.goto('/search?q=nothing&sd=all-public');

    await expect(page.getByText('No results found for')).toBeVisible();
  });

  test('asks for a login on Personal and has the results on Public', async ({
    page,
  }) => {
    await mockPublicSearch(page, [bookmark]);

    await page.goto('/search?q=testing&sd=all-mine');
    await expect(
      page.getByText('to search your personal bookmarks and notes')
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Public' }).click();
    await expect(page.getByText('A public bookmark')).toBeVisible();
  });
});
