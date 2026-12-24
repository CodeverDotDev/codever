import { expect, test } from '../support/personal-test';

const ID = '58adc01fa2cafbd63f74bd8d';

for (const { page: path, api, message, link, target } of [
  {
    page: `/my-bookmarks/${ID}/details`,
    api: `bookmarks/${ID}`,
    message: 'Bookmark not found',
    link: 'Go to my bookmarks',
    target: '/dashboard/bookmarks',
  },
  {
    page: `/my-bookmarks/${ID}/edit`,
    api: `bookmarks/${ID}`,
    message: 'Bookmark not found',
    link: 'Go to my bookmarks',
    target: '/dashboard/bookmarks',
  },
  {
    page: `/my-notes/${ID}/details`,
    api: `notes/${ID}`,
    message: 'Note not found',
    link: 'Go to my notes',
    target: '/dashboard/notes',
  },
  {
    page: `/my-notes/${ID}/edit`,
    api: `notes/${ID}`,
    message: 'Note not found',
    link: 'Go to my notes',
    target: '/dashboard/notes',
  },
]) {
  test(`says that an entry does not exist and offers a retry on ${path}`, async ({
    page,
  }) => {
    let status = 503;
    await page.route(`**/api/personal/users/*/${api}`, (route) =>
      route.fulfill({ status, json: {} })
    );
    await page.goto(path);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('could not be loaded');

    status = 404;
    await alert.getByRole('button', { name: 'Retry' }).click();
    await expect(alert).toContainText(message);

    await alert.getByRole('link', { name: link }).click();
    await expect(page).toHaveURL(target);
  });
}
