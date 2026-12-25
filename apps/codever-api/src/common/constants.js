const ENV = {
  DEV: 'development',
  TEST: 'test',
  PROD: 'production',
};

const DocType = {
  BOOKMARK: 'bookmark',
  NOTE: 'note',
};
// Page size when the client sends no limit, or an invalid one.
const DEFAULT_PAGE_SIZE = 50;
// Largest page a client can request. The UI loads collections in pages of 100
// and stops at the first shorter page, so a lower value would hide some.
const MAX_PAGE_SIZE = 100;
// Tags are small, and the UI requests up to 500 for tag suggestions.
const MAX_NUMBER_PUBLIC_TAGS = 500;
const MAX_NUMBER_STORED_BOOKMARKS_FOR_PERSONAL_STORE = 50;
const ALLOWED_HOME_TABS = ['feed', 'history', 'pinned', 'read-later'];

module.exports = {
  ENV,
  DocType,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_NUMBER_PUBLIC_TAGS,
  MAX_NUMBER_STORED_BOOKMARKS_FOR_PERSONAL_STORE,
  ALLOWED_HOME_TABS,
};
