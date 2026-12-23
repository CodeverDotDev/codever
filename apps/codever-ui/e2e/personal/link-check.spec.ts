import type { Page } from '@playwright/test';
import { expect, test } from '../support/personal-test';

const LINK_CHECKS = /\/api\/personal\/users\/[^/]+\/link-checks\//;

const RUN = {
  _id: 'run-1',
  state: 'running',
  startedAt: '2026-12-23T10:00:00.000Z',
  total: 2,
  done: 1,
  counts: { works: 1 },
};

/** Answers all link check requests; the local API is never asked. */
const mockLinkChecks = async (
  page: Page,
  answer: (method: string, path: string, url: URL) => unknown
) =>
  page.route(LINK_CHECKS, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split('/link-checks/')[1];
    const json = answer(request.method(), path, url) ??
      (path === 'exclusions'
        ? { sites: [], bookmarks: [] }
        : { results: [], total: 0 });
    return route.fulfill({ json });
  });

test('starts the first check from the dashboard and stops it', async ({
  page,
}) => {
  let run: typeof RUN | null = null;
  await mockLinkChecks(page, (method, path) => {
    if (method === 'POST') {
      run = { ...RUN, state: path === 'runs' ? 'running' : 'stopped' };
    }
    return path.startsWith('runs') ? { run, nextStartAt: null } : undefined;
  });

  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Check my public links' }).click();
  await expect(page).toHaveURL('/dashboard/link-check');
  await expect(page.getByText("You haven't checked your links yet")).toBeVisible();

  await page.getByRole('button', { name: 'Check my public links' }).click();
  await expect(page.getByRole('status')).toHaveText('Checking links…');
  await expect(page.getByText('1 of 2')).toBeVisible();

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status')).toHaveText('Stopped');
});

test('accepts a suggested link and undoes it', async ({ page }) => {
  const OLD = 'https://old.example.com/page';
  const NEW = 'https://new.example.com/page';
  let isAccepted = false;
  await mockLinkChecks(page, (method, path, url) => {
    if (method !== 'GET') {
      isAccepted = path.endsWith('/link');
      return {};
    }
    if (path === 'runs/latest') {
      return { run: { ...RUN, state: 'finished', done: 2 }, nextStartAt: null };
    }
    const group = isAccepted ? 'updated' : 'suggestions';
    if (path === 'results' && url.searchParams.get('group') === group) {
      const item = { bookmarkId: 'b1', name: 'Moved page' };
      return {
        total: 1,
        results: [
          isAccepted
            ? { ...item, location: NEW, previousLocation: OLD }
            : {
                ...item,
                location: OLD,
                newLocation: NEW,
                result: 'moved-different-address',
                reason: 'permanent-redirect',
              },
        ],
      };
    }
    return undefined;
  });

  await page.goto('/dashboard/link-check');
  const suggestions = page.getByTestId('link-check-group-suggestions');
  await expect(suggestions.getByRole('link', { name: OLD })).toBeVisible();
  await suggestions.getByRole('button', { name: 'Use new link' }).click();

  const updated = page.getByTestId('link-check-group-updated');
  await expect(updated.getByRole('link', { name: NEW })).toBeVisible();
  await expect(suggestions).toHaveCount(0);

  await updated.getByRole('button', { name: 'Undo' }).click();
  await expect(suggestions.getByRole('link', { name: OLD })).toBeVisible();
});

test('the badge is also visible in public search results', async ({ page }) => {
  const result = (id: string, overrides = {}) => ({
    _id: id,
    type: 'bookmark',
    name: `Result ${id}`,
    location: `https://example.com/${id}`,
    description: '',
    descriptionHtml: '',
    copyableFields: [],
    tags: ['e2e'],
    userId: 'user-1',
    public: true,
    likeCount: 0,
    createdAt: '2026-10-24T12:00:00.000Z',
    updatedAt: '2026-10-24T12:00:00.000Z',
    ...overrides,
  });
  await page.route('**/api/public/search-results?*', (route) =>
    route.fulfill({
      json: [result('works'), result('dead', { linkMayBeDead: true })],
    })
  );
  await page.goto('/search?q=result&sd=all-public');

  const cards = page.getByTestId('bookmark-list-element');
  await expect(cards).toHaveCount(2);
  await expect(
    cards.filter({ hasText: 'Result dead' }).getByText('link may be dead')
  ).toBeVisible();
  await expect(
    cards.filter({ hasText: 'Result works' }).getByText('link may be dead')
  ).toHaveCount(0);
});
