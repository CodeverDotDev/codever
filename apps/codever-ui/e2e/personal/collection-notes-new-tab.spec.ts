import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/personal-test';

const COLLECTION = '/my-collections/c1';
const NOTE = '/my-notes/58adc01fa2cafbd63f74bd8d/details';
const DIALOG = 'app-collection-contents-dialog';

/** Mocks one pinned collection with four notes and a bookmark. */
async function mockCollection(page: Page) {
  const collection = (userId: string) => ({
    _id: 'c1',
    type: 'collection',
    name: 'E2E collection',
    userId,
    items: [],
  });
  const userIdOf = (url: string) => url.match(/\/users\/([^/]+)/)![1];

  await page.route(/\/api\/personal\/users\/[^/]+\/pinned(\?|$)/, (route) =>
    route.fulfill({ json: [collection(userIdOf(route.request().url()))] })
  );
  await page.route(/\/users\/[^/]+\/collections\/c1$/, (route) => {
    const userId = userIdOf(route.request().url());
    const entry = { userId, public: false, tags: [] };
    const notes = ['First', 'Second', 'Third', 'Fourth'].map((name, i) => ({
      resourceId: `n${i}`,
      resourceType: 'note',
      resource: {
        ...entry,
        _id: i === 0 ? '58adc01fa2cafbd63f74bd8d' : `n${i}`,
        type: 'note',
        title: `${name} note`,
      },
    }));
    const bookmark = {
      resourceId: 'b1',
      resourceType: 'bookmark',
      resource: {
        ...entry,
        _id: 'b1',
        type: 'bookmark',
        name: 'A note about bookmarks',
        location: 'https://example.com',
      },
    };
    return route.fulfill({
      json: { ...collection(userId), populatedItems: [bookmark, ...notes] },
    });
  });
}

async function expectNewTab(page: Page, action: () => Promise<void>) {
  const popup = page.context().waitForEvent('page');
  await action();
  const tab = await popup;
  await tab.waitForURL(`**${NOTE}`);
  await tab.close();
}

/** Checks the control and the title clicks that must not leave `scope`. */
async function expectNewTabWays(page: Page, scope: Locator) {
  const title = scope.getByRole('link', { name: 'First note', exact: true });
  const control = scope.getByRole('link', {
    name: 'Open First note in new tab',
  });
  const filter = scope.getByPlaceholder(/^Filter/);
  await filter.fill('note');
  await expect(scope.locator('a.open-new-tab')).toHaveCount(4);

  await expect(control).toHaveCSS('opacity', '0');
  await title.hover();
  await expect(control).toHaveCSS('opacity', '1');
  await expectNewTab(page, () => control.click());

  await page.mouse.move(0, 0);
  await filter.focus();
  await expect(control).toHaveCSS('opacity', '0');
  await title.focus();
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS('opacity', '1');
  await expectNewTab(page, () => page.keyboard.press('Enter'));

  await expectNewTab(page, () => title.click({ modifiers: ['ControlOrMeta'] }));
  await expectNewTab(page, () => title.click({ button: 'middle' }));

  await expect(filter).toHaveValue('note');
  await expect(page).toHaveURL(COLLECTION);
  return title;
}

test.beforeEach(async ({ page }) => {
  await mockCollection(page);
  await page.goto(COLLECTION);
});

test('opens notes of the collection page in a new tab', async ({ page }) => {
  const title = await expectNewTabWays(
    page,
    page.locator('app-collection-detail')
  );

  await title.click();
  await expect(page).toHaveURL(NOTE);
});

test('opens notes of the contents dialog in a new tab', async ({ page }) => {
  await page.getByTitle('Show collection contents').first().click();
  const dialog = page.locator(DIALOG);
  const title = await expectNewTabWays(page, dialog);

  await title.click();
  await expect(page).toHaveURL(NOTE);
  await expect(dialog).toHaveCount(0);
});

test.describe('on a touch device', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('always shows the control', async ({ page }) => {
    const control = page
      .locator('app-collection-detail a.open-new-tab')
      .first();
    await expect(control).toHaveCSS('opacity', '1');

    await page.getByTitle('Show collection contents').first().click();
    await expect(page.locator(`${DIALOG} a.open-new-tab`).first()).toHaveCSS(
      'opacity',
      '1'
    );
  });
});
