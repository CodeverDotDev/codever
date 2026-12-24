import { expect, test } from '../support/public-test';

const ID = '58adc01fa2cafbd63f74bd8d';

test('says that a public bookmark does not exist', async ({ page }) => {
  await page.route(`**/api/public/bookmarks/${ID}`, (route) =>
    route.fulfill({ status: 404, json: { httpStatus: 404 } })
  );
  await page.goto(`/bookmarks/${ID}`);
  await expect(page.getByRole('alert')).toContainText('Bookmark not found');
});

test('offers a retry when a public bookmark fails to load', async ({
  page,
}) => {
  let isDown = true;
  await page.route(`**/api/public/bookmarks/${ID}`, (route) =>
    isDown
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ status: 404, json: {} })
  );
  await page.goto(`/bookmarks/${ID}`);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('could not be loaded');

  isDown = false;
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(alert).toContainText('Bookmark not found');
});
