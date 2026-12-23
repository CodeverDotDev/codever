import type { BrowserContext, Page } from '@playwright/test';

const API = /^http:\/\/localhost:3000\//;
const READ_ONLY = ['GET', 'HEAD', 'OPTIONS'];

/** Lets requests read from the local API, and aborts those that would write. */
export function blockWrites(context: BrowserContext) {
  return context.route(API, (route) =>
    READ_ONLY.includes(route.request().method())
      ? route.fallback()
      : route.abort()
  );
}

/** Entry point for playwright-cli, see .playwright/cli.config.json. */
export default ({ page }: { page: Page }) => blockWrites(page.context());
