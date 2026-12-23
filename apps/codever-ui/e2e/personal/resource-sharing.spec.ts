import type { Page } from '@playwright/test';
import { expect, test } from '../support/personal-test';

const SHARED_BOOKMARK = {
  shareLinkId: 'sl-1',
  resourceType: 'bookmark',
  resourceId: 'b-1',
  title: 'My Shared Bookmark',
  public: false,
  createdAt: '2026-10-24T12:00:00.000Z',
};
const SHARED_NOTE = {
  shareLinkId: 'sl-2',
  resourceType: 'note',
  resourceId: 'n-1',
  title: 'My Shared Note',
  public: true,
  createdAt: '2026-10-24T13:00:00.000Z',
};

/** Answers the list for any page and limit, with the links left at that time. */
async function mockShareLinks(page: Page, links: object[]) {
  await page.route('**/api/personal/users/*/share-links?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        items: links,
        page: Number(params.get('page')),
        limit: Number(params.get('limit')),
        total: links.length,
      },
    });
  });
}

test.describe('Resource sharing management (Shared by me)', () => {
  test('displays active shared links on the Shared by me page', async ({
    page,
  }) => {
    await mockShareLinks(page, [SHARED_BOOKMARK, SHARED_NOTE]);
    await page.goto('/dashboard/shared');

    await expect(
      page.locator('h2').filter({ hasText: 'Shared by me' })
    ).toBeVisible();
    const list = page.locator('app-shared-by-me');
    await expect(list.getByText('My Shared Bookmark')).toBeVisible();
    await expect(list.getByText('My Shared Note')).toBeVisible();
    await expect(list.getByText('Public', { exact: true })).toBeVisible();
  });

  test('allows stopping sharing from dashboard', async ({ page }) => {
    const links = [{ ...SHARED_BOOKMARK, title: 'Shared Bookmark To Revoke' }];
    await mockShareLinks(page, links);
    await page.route(
      '**/api/personal/users/*/share-links/sl-1',
      async (route) => {
        expect(route.request().method()).toBe('DELETE');
        links.length = 0;
        await route.fulfill({ status: 204 });
      }
    );

    await page.goto('/dashboard/shared');
    await page.getByRole('button', { name: 'Stop sharing' }).click();

    const dialog = page.locator('app-stop-sharing-dialog');
    await expect(dialog).toBeVisible();
    const deleted = page.waitForRequest(
      (request) =>
        request.method() === 'DELETE' &&
        request.url().endsWith('/share-links/sl-1')
    );
    await dialog.getByRole('button', { name: 'Stop sharing' }).click();
    await deleted;

    await expect(
      page.getByText('You do not have any active share links.')
    ).toBeVisible();
  });
});
