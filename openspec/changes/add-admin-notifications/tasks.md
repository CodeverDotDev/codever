# Tasks

## 1. Manage notifications (codever-api)

- [x] 1.1 Add the `Notification` model with a derived status. Unit-test the
  status of drafts, published, ended and withdrawn notifications.
- [x] 1.2 Add a service to list, create, change, delete, publish and withdraw
  notifications, with conditional updates for changes of status. Unit-test the
  limits and unknown fields; integration-test every refused change and two
  publications at once.
- [x] 1.3 Add the routes below `/api/admin/notifications` and describe them in
  OpenAPI. Integration-test 403 without the role, 400, 404 and 409.
- [x] 1.4 Record publication, withdrawal and corrections in the audit log and
  accept the new filters. Integration-test them, and that drafts are not
  recorded.

## 2. Notifications for users (codever-api)

- [x] 2.1 Add `GET /api/personal/users/:userId/notifications` and describe it
  in OpenAPI. Integration-test 401 and 403, an older and a newer account, an
  account without creation time, the audience `all`, dismissed, ended and
  withdrawn notifications, and the order.

## 3. Show notifications (codever-ui)

- [x] 3.1 Add a notification box with sanitized Markdown. Check with Vitest
  that scripts are removed and links to other sites open in a new tab.
- [x] 3.2 Show one notification at a time in the main page, after the Terms of
  Service and the welcome message. Check with Vitest the order, a failed load,
  and that a failed dismissal keeps the box with an error.
- [x] 3.3 Remove the "What's New" box, its key and its tests. Verify with a
  search for the key, and by running the UI tests and the build.

## 4. Admin area (codever-ui)

- [x] 4.1 Add the Notifications tab with the list, and the form with preview.
  Check with Vitest the limits, the status and which fields are locked after
  publication.
- [x] 4.2 Add publish, withdraw and delete with confirmations. Check with
  Vitest that the confirmation names the audience, that cancelling changes
  nothing, and that a 409 reloads the list.
- [x] 4.3 Add the new actions and the type to the audit log page, without an
  owner link. Check with Vitest.

## 5. Check everything together

- [x] 5.1 In the browser, publish a notification for existing users. Check
  that an older account sees it and a new one doesn't, that Got it lasts after
  a reload, and that withdrawing hides it. Check a phone-sized window.
- [x] 5.2 Run the API and UI tests, lint, the UI build and
  `openspec validate add-admin-notifications --strict`.

## 6. Release

- [ ] 6.1 Deploy together with PR #177. Verify that the admin area
  opens in production and that no notification is shown yet.
- [ ] 6.2 Publish the notice about Privacy Policy 2.1 once the policy is live.
  Verify it with an older account.
- [ ] 6.3 When archiving, add Notifications to the areas listed in the scenario
  "Administrator opens the dashboard" of `admin-moderation`. Verify by
  reading it.
