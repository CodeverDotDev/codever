import { Page } from '@playwright/test';

import { expect, test } from '../support/public-test';

const LONG_TEXT = Array(40).fill('A line about what Codever offers.').join('\n\n');

/** A shared note, with a notification that arrives only after `release`. */
const openSharedNote = async (page: Page, text: string, lines: number) => {
  let release: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/public/notifications', async (route) => {
    await released;
    await route.fulfill({ json: { items: [{ id: 'n1', title: 'Keep what you found', text }] } });
  });
  await page.route('**/api/public/notes/shared/token', (route) =>
    route.fulfill({
      json: {
        _id: 'n456',
        title: 'Shared Note Title',
        content: Array(lines).fill('Some content.').join('\n\n'),
        contentType: 'markdown',
      },
    })
  );
  await page.goto('/notes/shared/token');
  await expect(page.getByText('Shared Note Title').first()).toBeVisible();
  return release;
};

const box = (page: Page) => page.locator('app-visitor-notifications section');
const gotIt = (page: Page) => box(page).getByRole('button', { name: 'Got it' });

test.describe('Notifications for visitors', () => {
  for (const lines of [1, 60]) {
    test(`appear at the bottom without moving a note of ${lines} lines`, async ({ page }) => {
      const release = await openSharedNote(page, 'It is [free](/register).', lines);
      const title = page.getByText('Shared Note Title').first();
      const before = await title.boundingBox();
      release();
      await expect(box(page)).toBeVisible();
      expect(await title.boundingBox()).toEqual(before);
      const { y, height } = await box(page).boundingBox();
      expect(Math.abs(y + height - page.viewportSize().height)).toBeLessThanOrEqual(20);

      // At the end of the page, nothing stays hidden behind the box.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const footer = await page.locator('footer').boundingBox();
      const end = await box(page).boundingBox();
      expect(footer.y + footer.height).toBeLessThanOrEqual(end.y + 1);
    });
  }

  test('stay hidden after Got it, and are not shown on the registration page', async ({ page }) => {
    const release = await openSharedNote(page, 'It is [free](/register).', 1);
    release();
    await box(page).getByRole('link', { name: 'free' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(box(page)).toHaveCount(0);
    await page.goBack();
    await gotIt(page).click();
    await expect(box(page)).toHaveCount(0);

    const loaded = page.waitForResponse('**/api/public/notifications');
    await page.reload();
    await loaded;
    await expect(page.getByText('Shared Note Title').first()).toBeVisible();
    await expect(box(page)).toHaveCount(0);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test('leave most of the screen free, and Got it stays visible', async ({ page }) => {
      const release = await openSharedNote(page, LONG_TEXT, 60);
      release();
      await expect(gotIt(page)).toBeInViewport({ ratio: 1 });
      const { height } = await box(page).boundingBox();
      expect(height).toBeLessThanOrEqual(0.4 * 667 + 1);
      const scrolls = await box(page)
        .locator('.notification-text')
        .evaluate((text) => text.scrollHeight > text.clientHeight);
      expect(scrolls).toBe(true);
    });
  });
});
