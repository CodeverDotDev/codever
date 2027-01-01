# Tasks

## 1. API (codever-api)

- [ ] 1.1 Add the audience `visitors` and describe it in OpenAPI.
  Integration-test that it can be saved and published, and not changed
  afterwards.
- [ ] 1.2 Name the audiences explicitly in the filter for signed-in users.
  Integration-test that older and newer accounts don't get a notification for
  visitors.
- [ ] 1.3 Add `GET /api/public/notifications` and describe it in OpenAPI.
  Integration-test that it works without a token, returns only published
  notifications for visitors with `id`, `title` and `text`, sends the cache
  header, and answers a CORS preflight request.

## 2. Visitors (codever-ui)

- [ ] 2.1 Store dismissed IDs in the browser. Check with Vitest that unknown
  IDs are removed and that blocked storage causes no error.
- [ ] 2.2 Show the box at the bottom for visitors. Check with Vitest the order,
  the next one after Got it, a failed load, the pages without a box,
  that it appears on privately shared links, and that signed-in users
  cause no request to the public endpoint.

## 3. Admin area (codever-ui)

- [ ] 3.1 Add the audience to the form, list and publish confirmation, with a
  hint about where it appears. Check with Vitest that the confirmation names
  visitors.

## 4. Check everything together

- [ ] 4.1 In the browser, with real cross-origin requests, publish one
  notification for visitors and one for users. Check that each appears only
  for its audience, that Got it lasts after a reload, that the content doesn't
  move, and that a long text leaves most of a phone screen free.
- [ ] 4.2 Run the API and UI tests, the Playwright tests for public pages,
  lint, the UI build and
  `openspec validate add-visitor-notifications --strict`.

## 5. Release

- [ ] 5.1 Archive `add-admin-notifications` before this change. Verify that
  `openspec/specs/user-notifications/spec.md` exists.
- [ ] 5.2 Add "dismissed messages" to section 8 of the Privacy Policy with its
  next update, in the page and in `documentation/legal/privacy-policy.md`.
- [ ] 5.3 Publish the first notification with an end date. Verify it in a
  private window and while signed in.
