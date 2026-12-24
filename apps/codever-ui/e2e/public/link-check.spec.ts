import { expect, test } from '../support/public-test';

const bookmark = (id: string, overrides = {}) => ({
  _id: id,
  type: 'bookmark',
  name: `Bookmark ${id}`,
  location: `https://example.com/${id}`,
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
  ...overrides,
});

test('visitors see which links may be dead, and can still open them', async ({
  page,
}) => {
  await page.route('**/api/public/bookmarks?*', (route) =>
    route.fulfill({
      json: [bookmark('works'), bookmark('dead', { linkMayBeDead: true })],
    })
  );
  await page.goto('/feed');

  const cards = page.getByTestId('bookmark-list-element');
  const dead = cards.filter({ hasText: 'Bookmark dead' });
  await expect(dead.getByText('link may be dead')).toBeVisible();
  await expect(
    dead.getByRole('link', { name: 'Bookmark dead' })
  ).toHaveAttribute('href', 'https://example.com/dead');
  await expect(
    cards.filter({ hasText: 'Bookmark works' }).getByText('link may be dead')
  ).toHaveCount(0);

  // the page the checker's user agent points to
  await page.goto('/link-check');
  await expect(
    page.getByRole('heading', { name: "Codever's link checker" })
  ).toBeVisible();
});
