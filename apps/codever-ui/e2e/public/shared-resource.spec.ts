import { expect, test } from '../support/public-test';

const REFERRER_POLICY = 'meta#shared-resource-referrer-policy';

test.describe('Shared resource public page and referrer privacy', () => {
  test('establishes document-level no-referrer protection on direct shared bookmark load', async ({
    page,
  }) => {
    await page.route('**/api/public/bookmarks/shared/test-token-123', (route) =>
      route.fulfill({
        json: {
          _id: 'b123',
          name: 'Shared Bookmark Title',
          location: 'https://example.com/target',
          tags: ['sharing', 'privacy'],
        },
      })
    );

    await page.goto('/bookmarks/shared/test-token-123');

    // Content is displayed read-only
    await expect(page.getByText('Shared Bookmark Title').first()).toBeVisible();
    await expect(
      page.getByText('https://example.com/target').first()
    ).toBeVisible();

    // Document-level meta tag must be present
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
      'content',
      'no-referrer'
    );
  });

  test('establishes document-level no-referrer on shared note, and removes when leaving', async ({
    page,
  }) => {
    await page.route('**/api/public/notes/shared/note-token-456', (route) =>
      route.fulfill({
        json: {
          _id: 'n456',
          title: 'Shared Note Title',
          content: '# Note Heading\nShared content details.',
          contentType: 'markdown',
        },
      })
    );
    const aboutTitle = page.locator('[data-test*=about-entry-title]').first();

    // Start on another public page
    await page.goto('/about');
    await expect(aboutTitle).toBeVisible();
    await expect(page.locator(REFERRER_POLICY)).toHaveCount(0);

    // Open the shared note
    await page.goto('/notes/shared/note-token-456');
    await expect(page.getByText('Shared Note Title').first()).toBeVisible();
    await expect(page.locator(REFERRER_POLICY)).toHaveAttribute(
      'content',
      'no-referrer'
    );

    // Leave for the about page
    await page.goto('/about');
    await expect(aboutTitle).toBeVisible();
    await expect(page.locator(REFERRER_POLICY)).toHaveCount(0);
  });

  test('displays unavailable message for 404/revoked token', async ({
    page,
  }) => {
    await page.route(
      '**/api/public/bookmarks/shared/invalid-or-revoked',
      (route) => route.fulfill({ status: 404, json: { message: 'Not found' } })
    );

    await page.goto('/bookmarks/shared/invalid-or-revoked');
    await expect(page.getByText('This link is unavailable.')).toBeVisible();
  });
});
