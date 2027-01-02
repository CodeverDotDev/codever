# Tasks

## 1. Case storage and reporting

- [x] 1.1 Add case and report models with active-target and per-revision
  uniqueness, queue indexes and closure-based expiry. Verify concurrent
  inserts and expiry dates in MongoDB integration tests.
- [x] 1.2 Implement public-only target lookup and revision comparison.
  Unit-test URL, tags, copyable fields, Markdown and notebook edits, and
  confirm likes and visits do not invalidate a review.
- [x] 1.3 Implement case creation, report consolidation and cleanup of
  interrupted inserts. Integration-test concurrent reporters, same-user
  retries, reporting after an edit and a race with case closure.
- [x] 1.4 Add the shared per-account minute counter and 429 error mapping.
  Test simultaneous attempts across two service instances, `Retry-After`,
  account isolation and UTC minute rollover.
- [x] 1.5 Mount the personal content-reports route with authentication,
  subject validation, strict inputs and no-store responses. Document it
  in `docs/openapi/openapi.yaml`. Test 204, 400, 401, 403, 404 and 429,
  including private entries and forged reporter IDs.

## 2. Admin case reads and entry lifecycle

- [x] 2.1 Add admin-only case list and detail routes with no-store responses
  and OpenAPI documentation. Extend admin integration tests for access,
  stable pagination, reason counts, changed markers, current content,
  anonymous report details and missing or withdrawn targets.
- [x] 2.2 Close cases on owner withdrawal or deletion, including partial
  note updates and bulk deletes. Test that private entries disappear from
  totals and detail, and republication permits a fresh case.
- [x] 2.3 Close externally handled cases from existing admin actions,
  including legacy and bulk paths. Test partial success, unchanged inputs
  and audit output, and restoration without reviving old reports.
- [x] 2.4 Apply expiry on closure and reconcile interrupted expiry updates.
  Test the 90-day cutoff without waiting for physical TTL deletion. Verify
  ordinary public, personal, share-link and export payloads contain no
  report data, and permanent action records remain independent.
- [x] 2.5 Expose and document the admin-only direct review GET. Test
  current content with and without reports, no writes on open, no-store,
  case-bound revisions and 400/403/404 responses for both entry types.

## 3. Human decisions and enforcement

- [x] 3.1 Implement the classification/action rules, required rationale,
  server-derived actor and conditional case claim. Unit-test invalid
  pairs, missing fields, spoofed metadata and off-topic unpublish only.
  Validate and store optional plain-text `ownerMessage` separately on
  unpublish only. Test blank, non-string, 500 and 501 character values,
  rejection on keep/delete and absence from permanent audit records.
- [x] 3.2 Bind existing admin unpublish and delete operations to the
  reviewed public revision when called from a case. Integration-test
  edits between read and mutation, competing decisions, unused snapshot
  cleanup and exactly one audit action for successful enforcement.
- [x] 3.3 Correlate enforcement with its audit record and reconcile
  unresolved claims. Inject failures before mutation and after audit;
  verify explicit errors, safe recovery and no duplicate enforcement.
  Document manual handling of uncertain outcomes in the API documentation.
- [x] 3.4 Expose and document the protected decision route in OpenAPI.
  Test its response, 400/403/404/409/503 failures, keep without enforcement,
  unchanged share links on unpublish and deletion cleanup and restore.
- [x] 3.5 Route direct decisions through the same service and document
  the POST contract. Test resolving the existing case or recording one
  `admin_initiated` decision without a report, case/entry mismatch, a new
  report during review, competing queue decisions and stale retries.
- [x] 3.6 Implement current notice eligibility and the protected detail
  route. Document both decision inputs and the owner response in OpenAPI.
  Test both review paths, reason and optional message only, authentication,
  ownership, no-store, private edits, expiry, deletion and no revival on
  restore or republication. Verify legacy actions create no notices.
- [x] 3.7 Implement and document the personal badge lookup. Test batches
  of 0, 1, 100 and 101 entries, mixed types, invalid input, access checks,
  omission of foreign and inactive targets, no-store and ID-only results.

## 4. Reporting experience

- [x] 4.1 Add a shared report dialog and typed personal API client. Use
  Vitest to check reasons, details limits, cancellation, acknowledgment,
  retained input on failure and retry timing on 429.
- [x] 4.2 Wire Report into public bookmark and note lists and details, and
  Flag for review into admin Public content. Test signed-in visibility,
  guest, private and share-link exclusions, and use of the caller's ID.
- [x] 4.3 Explain report and owner message audiences and retention in the
  privacy notice and warn against personal information in the report dialog.
  Verify the rendered text with privacy page and dialog component tests.

## 5. Admin review experience

- [x] 5.1 Add the guarded Review queue child route, tab and uncached
  `AdminService` calls. Update route and dashboard tests to cover the
  additional tab, unchanged default and role, and exact HTTP requests.
- [x] 5.2 Build queue and detail views. Test paging, loading, empty and
  error states, plain-text rendering, earlier-version reports and current
  public content for both entry types with Vitest.
- [x] 5.3 Share the decision dialog and typed admin client across queue
  and direct review. Test existing reports, classification and rationale,
  Make private defaults, off-topic restrictions, confirmation, cancellation,
  queue refresh, 404, mandatory re-review on 409 and visible 503 failures.
- [x] 5.4 Restrict card Edit, Delete and the details `e` shortcut to owners.
  Remove direct admin deletion from the bookmark card. Replace the Vitest
  expectations for admins editing or deleting another user's bookmark.
  Verify owners, including admins, retain personal actions on public and
  private bookmarks and notes without seeing Moderate.
- [x] 5.5 Show Moderate in place of Edit and Delete to admins on other
  users' public cards. Test both types, unresolved identity, role and
  ownership changes, private and share-link exclusions, and opening the
  decision dialog without filing a report.
- [x] 5.6 Update search, feed, list and detail views after a decision.
  Test removal only on successful enforcement, unchanged results on keep
  or cancel, retained search context and no owner-side deletion on unpublish.
- [x] 5.7 Build the shared notice component. Use Vitest to verify blue
  off-topic information, orange spam, misleading and other warnings, red
  inappropriate warnings, distinct wording, severity labels, Terms links
  and safe plain-text display of the optional message.
- [x] 5.8 Add a separate owner message field and preview to both decision
  flows. Test audience labels, no submission on preview, length limits,
  action changes and no fallback to internal rationale or reports.
- [x] 5.9 Add the uncached personal notice client and list badges. Test
  one lookup per batch, stale responses on page or user changes, errors,
  and no disclosure on shared or public views for either entry type.
- [x] 5.10 Show the full notice on private owner details and beside Public
  in both edit forms. Verify preview parity, no notice on creation or copy,
  continued visibility until successful publication, and unchanged save
  and republish controls in Vitest.

## 6. Integrated checks

- [x] 6.1 Run targeted API unit and integration suites, affected Angular
  Vitest suites and the UI build. Verify existing admin dashboard
  single-entry and bulk actions, audit, sharing and restore still pass.
- [x] 6.2 On disposable local data, report both types as a regular user,
  flag as admin, edit during review, then keep one and unpublish the
  other. Verify public search before and after, case closure, no reporter
  disclosure and no moderation payloads in browser storage.
- [x] 6.3 Moderate an unreported feed bookmark and a reported search note
  directly. Verify in-place updates, no duplicate case or audit action,
  the owner's off-topic explanation and continued access via a share link.
- [x] 6.4 Unpublish spam with different internal and owner text. Compare
  preview, private list badge, details and edit form. Verify only intended
  text is shown, no account penalty occurs, publication clears the notice
  and no message leaks to shares, exports, drafts or browser storage.

## 7. Review findings

- [x] 7.1 Validate the entry type of bulk actions strictly. Unit-test arrays,
  inherited property names and query operators.
- [x] 7.2 Repeat recovery and release abandoned claims that no longer block
  an uncertain outcome. Integration-test keep, a withdrawn entry, a recent
  claim and an unproven unpublish before and after republication.
- [x] 7.3 Add `ifPublic` to personal updates, documented in OpenAPI, and send
  it from both editors, checklists and Undo last save. Integration-test the
  409 and the unchanged notice; check with Vitest that edits are kept and
  deliberate publication still works.
- [x] 7.4 Align the dashboard, audit log, quick delete and undo specs with
  the changed admin controls. Verify with `openspec validate --strict`.
- [x] 7.5 Let owners dismiss a notice on details. Integration-test access,
  repetition, badges and a new decision after republication. Check with
  Vitest that the edit form keeps the notice and a failed save does not
  hide it. Document the route in OpenAPI and the record in the privacy text.
- [x] 7.6 Hide Report on the user's own entries. Check both types with
  Vitest, for admin owners and for entries without a recorded owner.
- [x] 7.7 Replace the action list in the decision dialog with buttons and a
  confirmation step. Check with Vitest which classification enables Delete,
  Back, an unsent owner message, double-clicks and a failed save.
- [ ] 7.8 When archiving, remove "and administrators" from the Purpose of
  `bookmark-quick-delete`; a delta cannot change it. Verify by reading it.
- [x] 7.9 Suggest a rationale and a message to the owner for each
  classification. Check with Vitest that they are inserted only on request,
  that the rationale must be completed, and that own text is kept when the
  classification changes.
