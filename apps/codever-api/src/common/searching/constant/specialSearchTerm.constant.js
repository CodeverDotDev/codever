const SpecialSearchTerm = {
  language: 'lang:',
  site: 'site:',
  user: 'user:',
  privateOnly: 'private:only',
  publicOnly: 'public:only',
  scope: 'in:',
};

const SearchScope = Object.freeze({
  PINNED: 'pinned',
  HISTORY: 'history',
  READ_LATER: 'read-later',
  FAVORITES: 'favorites',
});

module.exports = { SpecialSearchTerm, SearchScope };
