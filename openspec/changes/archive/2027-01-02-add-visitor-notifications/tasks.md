# Tasks

## 1. API (codever-api)

- [x] 1.1 Add the audience `visitors` and describe it in OpenAPI.
  Integration-test that it can be saved and published, and not changed
  afterwards.
- [x] 1.2 Name the audiences explicitly in the filter for signed-in users.
  Integration-test that older and newer accounts don't get a notification for
  visitors.
- [x] 1.3 Add `GET /api/public/notifications` and describe it in OpenAPI.
  Integration-test that it works without a token, returns only published
  notifications for visitors with `id`, `title` and `text`, sends the cache
  header, and answers a CORS preflight request.

## 2. Visitors (codever-ui)

- [x] 2.1 Store dismissed IDs in the browser. Check with Vitest that unknown
  IDs are removed and that blocked storage causes no error.
- [x] 2.2 Show the box at the bottom for visitors. Check with Vitest the order,
  the next one after Got it, a failed load, the pages without a box,
  that it appears on privately shared links, and that signed-in users
  cause no request to the public endpoint.

## 3. Admin area (codever-ui)

- [x] 3.1 Add the audience to the form, list and publish confirmation, with a
  hint about where it appears. Check with Vitest that the confirmation names
  visitors.

## 4. Check everything together

- [x] 4.1 In the browser, with real cross-origin requests, publish one
  notification for visitors and one for users. Check that each appears only
  for its audience, that Got it lasts after a reload, that the content doesn't
  move, and that a long text leaves most of a phone screen free.
- [x] 4.2 Run the API and UI tests, the Playwright tests for public pages,
  lint, the UI build and
  `openspec validate add-visitor-notifications --strict`.

## 5. Release

- [x] 5.1 Archive `add-admin-notifications` before this change. Verify that
  `openspec/specs/user-notifications/spec.md` exists.
- [x] 5.2 Deploy together with PR #177 and PR #178, the API first. Verify that
  the admin area opens in production and that no notification is shown yet.
- [x] 5.3 Publish the notice about Privacy Policy 2.1 once the policy is live.
  Verify it with an older account. The text is in the archived design of
  `add-admin-notifications`.
- [x] 5.4 Publish the first notification with an end date. Verify it in a
  private window and while signed in.

"Dismissed messages" in section 8 of the Privacy Policy is not part of this
change anymore. It waits for the next update of the policy, in the page and
in `documentation/legal/privacy-policy.md`.
