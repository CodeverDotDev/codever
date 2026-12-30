## Purpose

Let users keep quotes from a web page, with their own comments, on their
bookmark of that page, and return to the quoted place later.

## ADDED Requirements

### Requirement: Offer an annotation for selected text

The new-entry page SHALL offer "Annotation" next to "Bookmark" and "Note" when
it was opened with selected text and an `http` or `https` page URL. The
existing Bookmark and Note choices SHALL keep working as before.

#### Scenario: Text selected on a web page
- **WHEN** a user selects text on a web page and opens the extension
- **THEN** the popup offers Bookmark, Note and Annotation

#### Scenario: No web page URL
- **WHEN** the new-entry page is opened with a URL that is not `http` or
  `https`, or without selected text
- **THEN** Annotation is not offered

### Requirement: The extension sends the text around the selection

The extension SHALL send, with the selected text, up to 64 characters directly
before and up to 64 characters directly after it. When this text cannot be
read, the extension SHALL still open the popup without it. The extension SHALL
request no permissions beyond `activeTab`, `contextMenus` and `scripting`, and
SHALL read the page only after the user starts it.

#### Scenario: Selection inside a paragraph
- **WHEN** a user selects words in the middle of a paragraph and opens the
  extension
- **THEN** the popup receives the selection and the text around it

#### Scenario: Extension without the surrounding text
- **WHEN** the popup is opened by an older extension version that sends only
  the selection
- **THEN** the annotation can be saved without surrounding text

### Requirement: Find the bookmark of a page

`GET /api/personal/users/:userId/bookmarks/match?location=<url>` SHALL return
HTTP 200 with an array holding the user's bookmark for that page, or an empty
array. An exact URL match SHALL win. Otherwise URLs SHALL match when they are
equal after removing text fragments and these query parameters: names starting
with `utm_`, `gclid`, `fbclid` and `msclkid`. Any other difference, including
an ordinary `#section`, SHALL count as another page. If several bookmarks
match, the oldest SHALL be returned. A missing or invalid `location` SHALL
fail with `ValidationError`/HTTP 400.

#### Scenario: Page opened from a newsletter
- **WHEN** the user bookmarked `https://example.com/post` and looks up
  `https://example.com/post?utm_source=news`
- **THEN** the existing bookmark is returned

#### Scenario: Meaningful query parameter
- **WHEN** the user bookmarked `https://example.com/item?id=1` and looks up
  `https://example.com/item?id=2`
- **THEN** the array is empty

#### Scenario: Another user's bookmark
- **WHEN** only another user has bookmarked the page
- **THEN** the array is empty

### Requirement: Annotate a page that is already bookmarked

When the user chooses Annotation for a page they have bookmarked, the UI SHALL
show the bookmark's name, the quote as read-only text and an optional comment.
Saving SHALL add the annotation without changing the bookmark, and SHALL then
open the bookmark's details page. A failed save SHALL show an error and keep
the quote and comment, so the user can try again.

#### Scenario: Second quote on the same page
- **WHEN** a user annotates a page whose bookmark already has an annotation
- **THEN** the bookmark has both annotations and is otherwise unchanged

#### Scenario: Quote without a comment
- **WHEN** the user saves without entering a comment
- **THEN** the annotation is saved with the quote only

### Requirement: Annotate a page that is not bookmarked yet

When the page is not bookmarked, the UI SHALL show the new bookmark form
together with the quote and the optional comment, and one save SHALL create
both. The quote SHALL NOT be copied into the bookmark's description. If the
bookmark is created but the annotation is not, the UI SHALL say so, keep the
quote and comment, and let the user save the annotation again without creating
another bookmark.

#### Scenario: Bookmark and annotation in one save
- **WHEN** the user completes the form for a page that is not bookmarked and
  saves
- **THEN** the bookmark exists with the annotation attached

#### Scenario: Only the bookmark was saved
- **WHEN** the bookmark is created and saving the annotation fails
- **THEN** the UI says that the bookmark was saved and the annotation was not
- **AND** trying again adds the annotation to that bookmark

#### Scenario: Bookmark cannot be saved
- **WHEN** creating the bookmark fails
- **THEN** no annotation is created and the quote and comment are kept

### Requirement: Warn before losing a comment

When the user leaves an annotation form or the comment editor with an unsaved,
changed comment, the UI SHALL ask for confirmation. An untouched form with
only the captured quote SHALL close without confirmation.

#### Scenario: Comment entered
- **WHEN** a user enters a comment and closes the popup without saving
- **THEN** the browser's leave confirmation is requested

#### Scenario: Nothing entered
- **WHEN** a user closes the popup without entering anything
- **THEN** no confirmation is shown

### Requirement: Store annotations

`POST /api/personal/users/:userId/annotations` SHALL accept `bookmarkId`,
`quote`, and optional `prefix`, `suffix` and `comment`. It SHALL respond with
HTTP 201 and the annotation, holding those values and `_id`, `createdAt` and
`updatedAt`.

- `quote` SHALL hold 1 to 2,000 characters and not only whitespace.
- `prefix` and `suffix` SHALL each hold at most 64 characters.
- `comment` SHALL hold at most 5,000 characters.
- A bookmark SHALL hold at most 200 annotations.

Input outside these limits SHALL fail with `ValidationError`/HTTP 400. Nothing
SHALL be shortened silently. A bookmark that is missing or belongs to another
user SHALL fail with `NotFoundError`/HTTP 404. Failed requests SHALL store
nothing.

#### Scenario: Quote too long
- **WHEN** a user chooses Annotation for a selection of 2,500 characters
- **THEN** the UI explains the 2,000 character limit and does not save
- **AND** the same request to the API is rejected with HTTP 400

#### Scenario: Another user's bookmark
- **WHEN** a request names a public bookmark of another user
- **THEN** the response is HTTP 404 and nothing is stored

### Requirement: List annotations

`GET /api/personal/users/:userId/annotations` SHALL return HTTP 200 with all
of the user's annotations. With `bookmarkId`, it SHALL return only those of
that bookmark, oldest first, and SHALL fail with `NotFoundError`/HTTP 404 when
the bookmark is missing or belongs to another user.

The personal details page of a bookmark SHALL list its annotations, oldest
first, with quote, comment and date. Quotes SHALL be shown as plain text.
Comments SHALL be rendered as Markdown with unsafe HTML removed. A bookmark
without annotations SHALL show no annotations section. When loading fails, the
page SHALL still show the bookmark and offer to load the annotations again.

#### Scenario: Bookmark with annotations
- **WHEN** the owner opens the personal details page of a bookmark with two
  annotations
- **THEN** both are listed, the older one first

#### Scenario: HTML in a quote
- **WHEN** a quote contains `<img src=x onerror=alert(1)>`
- **THEN** it is shown as text and nothing runs

#### Scenario: Annotations cannot be loaded
- **WHEN** loading the annotations fails
- **THEN** the bookmark is shown with an error and a retry for the annotations

### Requirement: Open the page at the quote

Each listed annotation SHALL offer "Open at quote", which opens the bookmark's
current URL in a new tab with a text fragment for the quote. An ordinary
`#section` in the URL SHALL be kept. When the browser does not support text
fragments or the text is no longer on the page, the page SHALL open normally.
The bookmark's stored URL SHALL NOT change.

#### Scenario: Text still on the page
- **WHEN** the owner clicks "Open at quote" in a browser with text fragment
  support and the quote is unchanged on a static page
- **THEN** the page opens scrolled to the highlighted quote

#### Scenario: Repeated phrase
- **WHEN** the quote occurs several times and surrounding text was captured
- **THEN** the page opens at the occurrence that was selected

#### Scenario: Text was changed
- **WHEN** the quoted text was removed from the page
- **THEN** the page opens without a highlight
- **AND** the quote can still be read in Codever

#### Scenario: Bookmark URL was edited
- **WHEN** the owner changes the URL of an annotated bookmark
- **THEN** the annotations stay on the bookmark and open the new URL

### Requirement: Edit and delete annotations

`PATCH /api/personal/users/:userId/annotations/:annotationId` with `comment`
SHALL update the comment and respond with HTTP 200 and the annotation. An
empty comment SHALL remove it. Any other field SHALL fail with
`ValidationError`/HTTP 400. `DELETE` on the same path SHALL respond with HTTP
204. Both SHALL fail with `NotFoundError`/HTTP 404 when the annotation is
missing or belongs to another user. The UI SHALL ask for confirmation before
deleting.

#### Scenario: Edit a comment
- **WHEN** the owner changes a comment and saves
- **THEN** the new comment is shown and the quote is unchanged

#### Scenario: Attempt to change the quote
- **WHEN** a `PATCH` request contains `quote`
- **THEN** the response is HTTP 400 and the annotation is unchanged

#### Scenario: Delete an annotation
- **WHEN** the owner deletes an annotation and confirms
- **THEN** it is gone, and the bookmark and its other annotations remain

### Requirement: Annotations are private

All annotation routes and the bookmark lookup SHALL require authentication and
a path user equal to the authenticated user, and SHALL otherwise fail with
HTTP 401. Annotations, including their number, SHALL NOT appear in public
bookmarks, sharing links, public profiles, link previews, admin views, or in
copies and clones of a bookmark. Making a bookmark public or sharing it SHALL
NOT change this.

#### Scenario: Public bookmark
- **WHEN** another user or a guest opens an annotated public bookmark
- **THEN** neither the page nor the API response shows any sign of annotations

#### Scenario: Shared bookmark
- **WHEN** someone opens the sharing link of an annotated bookmark
- **THEN** no annotation is shown or returned

#### Scenario: Copy to mine
- **WHEN** another user copies an annotated public bookmark
- **THEN** the copy has no annotations

#### Scenario: Token of another user
- **WHEN** a request uses the path of a user other than the token's user
- **THEN** the response is `UseridValidationError`/HTTP 401

### Requirement: Annotations are deleted with their bookmark

Deleting a bookmark in any way, by its owner or an administrator, SHALL delete
its annotations. Restoring a bookmark deleted by an administrator SHALL NOT
bring them back.

#### Scenario: Owner deletes a bookmark
- **WHEN** the owner deletes an annotated bookmark by id, by location or
  together with other private bookmarks of a tag
- **THEN** its annotations are deleted
- **AND** annotations of other bookmarks remain

#### Scenario: Administrator restores a bookmark
- **WHEN** an administrator deletes an annotated bookmark and restores it
- **THEN** the bookmark is back without annotations

### Requirement: Annotations in the Codever JSON export

The Codever JSON export of bookmarks SHALL include an `annotations` array on
each bookmark that has annotations, with `quote`, `prefix`, `suffix`,
`comment`, `createdAt` and `updatedAt`. If the annotations cannot be loaded,
the export SHALL fail with an error instead of leaving them out. The browser
HTML export SHALL NOT include annotations.

#### Scenario: Export an annotated bookmark
- **WHEN** a user exports their bookmarks as Codever JSON
- **THEN** each annotated bookmark in the file holds its annotations

#### Scenario: Annotations fail to load
- **WHEN** loading the annotations fails during the export
- **THEN** the dialog shows an error and no file is produced
