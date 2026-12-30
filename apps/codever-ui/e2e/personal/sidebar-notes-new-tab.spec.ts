import type { Page } from '@playwright/test';
import { expect, test } from '../support/personal-test';

const START = '/my-collections';
const LONG_TITLE = 'How to Configure Docker Compose Networks for Development';

const note = (id: string, title: string) => ({
  _id: id,
  type: 'note',
  title,
  public: false,
  tags: [],
});

/** Mocks the sidebar's Pinned and History lists. */
async function mockQuickAccess(page: Page) {
  await page.route(/\/api\/personal\/users\/[^/]+\/pinned(\?|$)/, (route) =>
    route.fulfill({
      json: [
        note('p1', 'Pinned note'),
        note('p2', LONG_TITLE),
        { _id: 'c1', type: 'collection', name: 'Pinned collection', items: [] },
      ],
    })
  );
  await page.route(/\/api\/personal\/users\/[^/]+\/history(\?|$)/, (route) =>
    route.fulfill({
      json: [
        note('h1', 'Visited note'),
        note('h2', LONG_TITLE),
        {
          _id: 'b1',
          type: 'bookmark',
          name: 'Visited bookmark',
          location: 'https://example.com',
          public: false,
          tags: [],
        },
      ],
    })
  );
}

test.beforeEach(async ({ page }) => {
  await mockQuickAccess(page);
  await page.goto(START);
});

for (const { list, id, longId } of [
  { list: 'Pinned', id: 'p1', longId: 'p2' },
  { list: 'History', id: 'h1', longId: 'h2' },
]) {
  test(`opens a note of the ${list} list in a new tab`, async ({ page }) => {
    const path = `/my-notes/${id}/details`;
    const entry = page.locator(`#sidebar-wrapper a.badge[href="${path}"]`);
    const icon = entry.getByTitle('Open in new tab');

    for (const button of ['left', 'middle'] as const) {
      const popup = page.context().waitForEvent('page');
      await icon.click({ button });
      const tab = await popup;
      await tab.waitForURL(`**${path}`);
      expect(page.context().pages()).toHaveLength(2);
      await tab.close();
      await expect(page).toHaveURL(START);
    }

    await entry.click({ position: { x: 20, y: 8 } });
    await expect(page).toHaveURL(path);
  });

  test(`keeps the icon visible next to a long title in ${list}`, async ({
    page,
  }) => {
    const sidebar = page.locator('#sidebar-wrapper .list-group');
    const icon = page
      .locator(`#sidebar-wrapper a.badge[href="/my-notes/${longId}/details"]`)
      .getByTitle('Open in new tab');

    await expect(icon).toBeInViewport({ ratio: 1 });
    const iconBox = await icon.boundingBox();
    const sidebarBox = await sidebar.boundingBox();
    expect(iconBox.x + iconBox.width).toBeLessThanOrEqual(
      sidebarBox.x + sidebarBox.width
    );
  });
}

test('shows the icon only on notes', async ({ page }) => {
  const sidebar = page.locator('#sidebar-wrapper');
  await expect(sidebar.getByText('Pinned collection')).toBeVisible();
  await expect(sidebar.getByText('Visited bookmark')).toBeVisible();

  await expect(sidebar.getByTitle('Open in new tab')).toHaveCount(4);
});
