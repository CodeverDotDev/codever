import { test as base } from '@playwright/test';
import { blockWrites } from './block-writes';

/**
 * Test for pages behind the login. It runs against the local API, but may only
 * read from it: writes are aborted unless the test mocks them with `page.route`.
 * Don't log out in a test, that would end the session all tests share.
 */
export const test = base.extend<{ readOnlyApi: void }>({
  readOnlyApi: [
    async ({ context }, use) => {
      await blockWrites(context);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
