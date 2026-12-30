## 1. Text fragment links

- [ ] 1.1 Try the fragment rules from design decision 2 on a static test page
  in Chrome, Firefox and Safari (repeated phrase, several paragraphs, partial
  words, `-` and `,` in the text). Verify by recording the results in
  design.md and correcting the rules where a browser differs.
- [ ] 1.2 Add the function that builds the "Open at quote" URL in codever-ui.
  Verify with Vitest tests for each rule, an existing `#section`, and missing
  surrounding text.

## 2. API: annotations

- [ ] 2.1 Add the `Annotation` model with its index and the input validator
  with the limits from the spec. Verify with `*.test.js` unit tests for each
  limit.
- [ ] 2.2 Add the annotations service and router (create, list, edit comment,
  delete) and mount it. Verify with integration tests for success, 400, 401
  and 404, including another user's bookmark and annotation.
- [ ] 2.3 Add URL normalization and `GET /bookmarks/match`. Verify with unit
  tests for the normalization and integration tests for exact match, `utm_*`,
  other query parameters, `#section` and another user's bookmark.
- [ ] 2.4 Delete annotations in `cleanupDeletedBookmarks`, and in the delete by
  location and by tag. Verify with integration tests for every owner and
  admin delete path, and for an admin restore.
- [ ] 2.5 Verify with integration tests that public, sharing and admin
  responses for an annotated bookmark contain no annotation data.
- [ ] 2.6 Add a script in `apps/codever-api/resources/db-migration/mongodb`
  that creates the index of the annotations collection, following
  `1798070400000_create-link-check-indexes-DONE.js`. Verify by running it
  twice against the local database: the index exists, matches the model, and
  the second run changes nothing.
- [ ] 2.7 Document the routes in `docs/openapi/openapi.yaml`. Verify that
  `/api/docs` shows them without errors.

## 3. API: restore

- [ ] 3.1 Restore annotations in the Codever JSON import. Verify with
  integration tests for the scenarios in the
  `codever-json-bookmarks-import` delta.

## 4. UI: capture

- [ ] 4.1 Add the annotation model and service without local caching. Verify
  with Vitest tests for the requests.
- [ ] 4.2 Offer "Annotation" on `/new-entry` and pass on `prefix` and
  `suffix`. Verify with component tests for a web URL, another URL scheme and
  a missing selection.
- [ ] 4.3 Add `/my-bookmarks/annotate` for a page that is already bookmarked,
  with quote limit, error handling and leave warning. Verify with component
  tests for save, failed save and a quote that is too long.
- [ ] 4.4 Support a page that is not bookmarked yet: bookmark form with the
  annotation, saved in order, with retry of the annotation only. Verify with
  component tests for success and for a failure of each step.

## 5. UI: show, manage and export

- [ ] 5.1 List annotations on the personal bookmark details page with "Open at
  quote", loading error and retry. Verify with component tests, including
  HTML in a quote and in a comment.
- [ ] 5.2 Add editing the comment and deleting with confirmation. Verify with
  component tests, including the leave warning.
- [ ] 5.3 Include annotations in the Codever JSON export and check that the
  import dialog sends them unchanged. Verify with Vitest tests, including a
  failed load of the annotations.
- [ ] 5.4 Describe annotations on the how-to pages for bookmarks and
  extensions. Verify with `npm run lint` and `npm run build`.

## 6. Browser extension

- [ ] 6.1 Send `prefix` and `suffix` from `launch-codever-dialog.js`. Verify by
  loading the extension unpacked in Chrome and Firefox and checking a normal
  selection, one in a text field, and no selection.
- [ ] 6.2 Raise the version and update the changelog, README and store
  description. Verify that `permissions` in `manifest.json` is unchanged and
  the package builds with `web-ext build`.
- [ ] 6.3 Test the whole flow against the local app: annotate a new and an
  already bookmarked page, use "Open at quote", and annotate a long quote in
  a non-Latin script. Verify that each quote is stored completely.
- [ ] 6.4 Check in Mozilla's current documentation whether updates of existing
  extensions must declare `data_collection_permissions` in `manifest.json`.
  If so, add the entry for the page address, title and text that are sent.
  Verify that the source and result are noted in the extension README, and,
  if the entry was added, that `web-ext lint` accepts it, the extension still
  loads in Chrome, and the package is built again.

## 7. Release

- [ ] 7.1 Prepare Privacy Policy 2.1: name annotations under "Your content"
  and add the waiting "Link checks" paragraph from `design.md` of the archived
  change `check-bookmark-links`. Update
  `documentation/legal/privacy-policy.md`, the `/privacy-policy` page and
  `PRIVACY_POLICY_VERSION`, with the release date as effective date. Leave the
  Terms of Service and their version in the UI and API at the current value,
  so nobody is asked to accept again. Verify with the UI and API tests, and
  by signing in as a user who accepted the current Terms: the new policy is
  shown and no acceptance dialog opens. Publish it together with the UI that
  offers annotations.
- [ ] 7.2 Check the data disclosures in the Chrome and Firefox store listings
  against what the extension sends. Verify that the owner has confirmed them
  before the package is submitted.
- [ ] 7.3 Run the API unit and integration tests, and the UI tests, lint and
  build. Verify that all pass.
