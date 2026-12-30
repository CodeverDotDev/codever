## Why

Text selected on a web page can be saved to Codever as a bookmark description
or a note, but its place on the page is lost. A user also has only one
bookmark per URL, so there is no good place for several separate quotes from
the same page.

## What Changes

- Selecting text and opening the extension offers **Annotation** next to
  Bookmark and Note. An annotation is a quote with an optional comment,
  attached to the user's bookmark of that page.
- If the page is not bookmarked yet, the bookmark and the annotation are saved
  from one form.
- The bookmark's personal details page lists its annotations. "Open at quote"
  opens the page at the quoted text through a standard text fragment link.
- The owner can edit the comment and delete the annotation. The quote stays as
  captured.
- Annotations are always private, also when the bookmark is public or shared.
- Annotations are deleted with their bookmark, and are part of the Codever
  JSON export and restore.
- The browser extension also sends the few words before and after the
  selection, so a repeated phrase opens at the right place. It needs no new
  permissions, site access or login.

Not included: highlights drawn on the page by the extension, sharing
annotations, searching in them, showing them through the MCP server, and
sending the surrounding text from the bookmarklet.

## Capabilities

### New Capabilities

- `bookmark-annotations`: capturing quotes from a web page on a bookmark,
  returning to them, managing them, and keeping them private.

### Modified Capabilities

- `codever-json-bookmarks-import`: a restored bookmark also gets the
  annotations stored with it in the file.

## Impact

- **Apps:** codever-api, codever-ui and codever-browser-extension.
- **Routes:** new personal (authenticated) routes under
  `/api/personal/users/:userId/annotations`, and a new personal route that
  finds the user's bookmark for a page. No public route changes.
- **Mongoose models:** new `Annotation` model with its own collection. The
  `Bookmark` model does not change, and no data migration is needed.
- **Existing behavior touched:** every way of deleting bookmarks, the Codever
  JSON export and restore, the new-entry page and the new bookmark form.
- **Dependencies:** none are added.
- **Browser stores:** a new extension version with unchanged permissions. The
  store data disclosures need a check, because a little more page text is
  sent.
- **Privacy Policy:** "Your content" does not name annotations yet.
