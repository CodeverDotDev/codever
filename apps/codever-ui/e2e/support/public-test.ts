import { test as base } from '@playwright/test';

const API_OR_KEYCLOAK = /^http:\/\/localhost:(3000|8480)\//;
const COOKIE_CHECK = /\/3p-cookies\/step1\.html/;
const LOGIN_CHECK = /\/protocol\/openid-connect\/auth\?/;

/**
 * Test for public pages: they never reach Keycloak or the API, so they give the
 * same result whether or not these are running. Mock the API responses a test
 * needs with `page.route`; routes added later win over the ones below.
 */
export const test = base.extend<{ anonymousVisitor: void }>({
  anonymousVisitor: [
    async ({ context }, use) => {
      await context.route(API_OR_KEYCLOAK, (route) => route.abort());

      // Without these two answers keycloak-js waits 10 seconds on every page
      // load. "supported" keeps it on the hidden iframe; with "unsupported" it
      // would send the whole page to Keycloak.
      await context.route(COOKIE_CHECK, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<script>parent.postMessage("supported", "*")</script>',
        })
      );
      // Keycloak's answer for a visitor who isn't logged in.
      await context.route(LOGIN_CHECK, (route) => {
        const params = new URL(route.request().url()).searchParams;
        const state = encodeURIComponent(params.get('state') ?? '');
        return route.fulfill({
          status: 302,
          headers: {
            location: `${params.get(
              'redirect_uri'
            )}#error=login_required&state=${state}`,
          },
        });
      });

      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
