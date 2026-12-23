import { expect, test } from '../support/public-test';

/** Enough entries to make the feed scroll under the fixed top bar. */
const FEED = Array.from({ length: 10 }, (_, i) => ({
  _id: `feed-${i}`,
  type: 'bookmark',
  name: `Feed bookmark ${i}`,
  location: `https://example.com/${i}`,
  description: 'A public bookmark',
  descriptionHtml: '<p>A public bookmark</p>',
  copyableFields: [],
  tags: ['e2e'],
  userId: 'user-1',
  userDisplayName: 'Mock',
  public: true,
  language: 'en',
  likeCount: 0,
  createdAt: '2026-10-24T12:00:00.000Z',
  updatedAt: '2026-10-24T12:00:00.000Z',
}));

test('redirects the root and navigates between landing pages', async ({
  page,
}) => {
  await page.route('**/api/public/bookmarks?*', (route) =>
    route.fulfill({ json: FEED })
  );
  const tab = (name: string) =>
    page.locator('a[mat-tab-link]').filter({ hasText: name });

  await page.goto('/');
  await expect(page).toHaveURL('/feed');
  await expect(
    page
      .locator('[data-test*=login-register-btn]')
      .filter({ hasText: 'Login / Register' })
      .first()
  ).toBeVisible();
  await expect(tab('Feed')).toBeVisible();
  await expect(page.getByText('Feed bookmark 9')).toBeAttached();

  await tab('History').click();
  await expect(page).toHaveURL('/history');
  await expect(page.locator('[data-test*=history-tab-alert]')).toContainText(
    'History'
  );

  await tab('Pinned').click();
  await expect(page).toHaveURL('/pinned');
  await expect(page.locator('[data-test*=pinned-tab-alert]')).toContainText(
    'Pinned'
  );

  await tab('Read Later').click();
  await expect(page).toHaveURL('/read-later');
  await expect(page.locator('[data-test*=readlater-tab-alert]')).toContainText(
    'Read Later'
  );
});

test('redirects legacy landing URLs', async ({ page }) => {
  await page.goto('/?tab=pinned');
  await expect(page).toHaveURL(/^[^?]*\/pinned(\?|$)/);

  await page.goto('/readlater');
  await expect(page).toHaveURL('/read-later');

  await page.goto('/public/history');
  await expect(page).toHaveURL('/history');
});

test('does not redirect stale favorites and watched-tags paths', async ({
  page,
}) => {
  for (const path of ['/favorites', '/watched-tags']) {
    await page.goto(path);
    // The app is up, so a redirect would have happened by now.
    await expect(page.getByRole('combobox')).toBeVisible();
    await expect(page).toHaveURL(path);
  }
});
