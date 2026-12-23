## Why

Users want to hand a note's URL to an MCP-connected agent or paste it
elsewhere, but today they must open the note and copy the address from the
browser. Bookmarks already offer a one-click copy of their URL; notes don't.

## What Changes

- Add a "Copy link to note" button to the note card in **codever-ui**, so it
  appears in search results, in the other lists that show note cards (home,
  dashboard, public notes) and on the note details page.
- The button copies the note's full URL, the same page its title links to:
  - the user's own notes, public or private: `/my-notes/<id>/details`
  - other users' public notes: `/notes/<id>/details`
- Show it as a small copy icon after the note's title and Public/Private
  badge, the same icon as beside a bookmark's URL. The larger
  icons at the top right stay as they are. Notebook notes get it too.
- Briefly show "Copied" after a successful copy, as for bookmarks. Show an
  error message when the copy fails.
- Don't show the button on pages opened through a sharing link: the visitor
  may not be able to open the note's normal URL.

Out of scope:

- The Share dialogs and the links they copy. Sharing with other people stays
  their job; a copied `/my-notes/...` link only opens for the note's owner.
- Accepting URLs in the MCP tools. Agents take the id from the link.
- Bookmarks, and a copy button for a note's reference.
- My Collections: a collection's page and the collection contents dialog list
  note titles without the note card, so they don't get the button.

## Capabilities

### New Capabilities

- `note-link-copy`: copying a note's own URL from its card in lists, search
  results and the details page, including which URL is copied, where the
  action is offered, and its feedback.

### Modified Capabilities

None. `share-copy-with-details` covers only the Share dialogs, and
`copyable-entry-fields` only label/value fields and source context; their
requirements don't change.

## Impact

- **codever-ui**: the shared note details component (template, logic and unit
  tests), which renders notes in lists, search results and on details pages.
- **codever-api**: no changes. No public or personal API routes are touched.
- **Mongoose models**: no changes, no data migration.
- **Dependencies**: none added.
