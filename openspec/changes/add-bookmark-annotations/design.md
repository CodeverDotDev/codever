## Context

See proposal.md for the motivation. What shapes the approach:

- The extension injects `launch-codever-dialog.js` on click and opens
  `/new-entry` with the selection in the query string. It has no login and
  makes no API calls.
- `bookmarks` has a unique index on `{location, userId}`, and the lookup by
  location is an exact match.
- Updating a bookmark is a full `PUT` of the document.
- Bookmark documents are returned by public, sharing and admin routes.
- `cleanupDeletedBookmarks` removes what points to deleted bookmarks, but
  `deleteBookmarkByLocation` and `deletePrivateBookmarksByTag` do their own
  cleanup and do not call it.
- The Codever JSON export is built in the UI from `getAllMyBookmarks`.

## Goals / Non-Goals

**Goals:**

- Keep the extension close to its current size and permissions.
- Store enough about the position to draw highlights on the page later,
  without capturing old annotations again.

**Non-Goals:**

- Finding text again after a page has changed (fuzzy matching).
- PDFs, text inside frames, and pages that load their text late. Capture may
  work there, but "Open at quote" may only open the page.

## Decisions

### 1. Annotations get their own collection

`Annotation`: `bookmarkId`, `userId`, `quote`, `prefix`, `suffix`, `comment`
and timestamps, with an index on `{userId: 1, bookmarkId: 1, createdAt: 1}`.

*Alternative: an array on the bookmark.* Deletion and export would come for
free. But a full `PUT` from an edit form left open could overwrite newer
annotations, and every public, sharing and admin response would have to strip
them. With a separate collection, forgetting something hides an annotation
instead of publishing it.

*Alternative: notes with a `reference`.* This needs little new code, but fills
the notes list with single quotes and links them to a bookmark only by URL.

### 2. Quote with context, link built when needed

The stored form follows the W3C `TextQuoteSelector` (`exact`, `prefix`,
`suffix`). The UI builds the text fragment when it shows the link. Storing the
finished link would fix today's format, and putting it in `location` would
make each quote a different URL.

Rules for building the fragment, in one pure and unit-tested function:

- Keep an existing `#section` and append `:~:text=`.
- Percent-encode `-`, `,` and `&` as well. They have a meaning in the syntax,
  and `encodeURIComponent` leaves `-` as it is.
- Browsers match whole words. If the selection starts or ends inside a word,
  leave that partial word out. `prefix` and `suffix` therefore keep their
  whitespace next to the quote.
- A single text term cannot span blocks. Quotes with line breaks or more than
  about ten words use `start,end`, with the start taken from the first line
  and the end from the last.
- Add whole words of `prefix` and `suffix` as context when available. Context
  that does not match prevents the highlight, so take it only from the line
  next to the quote.
- If no whole word remains, link to the page without a fragment.

The link opens with `noopener`, which browsers need to apply text fragments
across sites. Task 1.1 checks these rules in real browsers before the rest is
built on them.

### 3. API routes

`annotations.router.js` -> `annotations.service.js` -> `Annotation`, mounted
at `/:userId/annotations` in `user.router.js`. Every route uses
`keycloak.protect()` and then `UserIdValidator.validateUserId(request)`, and
every query filters by `userId`. A separate path keeps annotations apart from
the bookmark responses and also serves the export, which needs all of them.

The list is not paged: one bookmark holds at most 200, and the export needs
the full list, like `getAllMyBookmarks`.

Malformed ids are answered like unknown ones, with 404. The limit of 200 is
checked before the insert, so parallel requests could exceed it slightly. That
is acceptable for a protective limit.

### 4. Finding the bookmark of a page

`GET /bookmarks/match` is registered before `/:bookmarkId`. It tries the exact
location first. If there is none, it reads the user's bookmarks whose location
starts with the same origin and path (escaped, anchored, so the existing index
helps) and compares the normalized URLs in code.

The existing `?location=` lookup stays exact, because the new bookmark form
and the import rely on it. Stored URLs are not rewritten.

*Alternative: store a normalized URL on every bookmark.* Faster, but it needs
a migration and changes the `Bookmark` model for a rare lookup.

### 5. One page for both cases

"Annotation" on `/new-entry` opens `/my-bookmarks/annotate`, which looks up
the bookmark:

```
 lookup --> found ------> annotation form ----------> details page
   |                          ^
   |                          | annotation failed: same quote,
   |                          | comment and the new bookmark
   +----> not found --> bookmark form + annotation --> details page
```

MongoDB runs without transactions here, so the UI saves the bookmark first and
then the annotation. If the second step fails, the page moves to the "found"
state, which already is the retry. No combined endpoint is needed.

The bookmark form is reused with the annotation fields as an optional part.
The quote is not passed as `desc`, so the description is still filled from the
page as for any new bookmark. Leave warnings use the existing editor
protection. Annotation forms have no stored drafts, like other captures from
the extension.

### 6. Extension

`launch-codever-dialog.js` reads the text before and after the selection from
its range and adds `prefix` and `suffix` to the `/new-entry` URL. A selection
inside a text field has no usable range, and any error leaves both out. The
UI must be released first; it works with both extension versions.

### 7. Caching

Annotations are always loaded from the API and never stored through
`HttpClientLocalStorageService`. They are private, and a cached list would be
out of date after an edit in another tab.

### 8. Export and restore

For the JSON export, the UI loads bookmarks and annotations and joins them by
`bookmarkId`. Annotations left over without a bookmark are ignored. The
restore creates annotations after each bookmark, using the same validator as
the create route.

## Risks / Trade-offs

- [Long selections in the popup URL can exceed server limits, especially in
  non-Latin scripts, where one character can take nine] -> This already
  applies to notes. The 2,000 character limit covers most quotes; task 6.3
  tests a long non-Latin one.
- [Quotes in the query string can appear in access logs, which are kept for 30
  days] -> Same as today for selected text. The surrounding text adds at most
  128 characters.
- [Pages can block or break text fragments] -> The page still opens, and the
  quote stays readable in Codever.
- [A deletion path is missed and leaves annotations behind] -> Cleanup lives
  in one function, and integration tests cover each path.
- [An administrator deletes a bookmark by mistake, and the owner's private
  annotations are lost even after a restore] -> Accepted. Keeping them would
  mean copying private comments into the moderation records.
- [An ordinary `#section` counts as another page, so annotating it can lead to
  a second bookmark] -> Accepted, because some apps use `#` for real pages.
- [Annotations make export files larger, and a restore request is limited to
  6 MB] -> The existing HTTP 413 applies.

## Migration Plan

1. Run the index script for the new collection, as was done for the link check
   collections. It creates the collection and its index, and can be run again
   safely.
2. Deploy the API.
3. Deploy the UI. Annotation works at once with the published extension, only
   without surrounding text.
4. Submit the new extension version to the Chrome and Firefox stores.

Rollback: deploy the previous UI and API. The collection stays unused, but
bookmarks deleted in the meantime leave their annotations behind; delete
annotations without a bookmark before enabling the feature again.
