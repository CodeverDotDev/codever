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
});

module.exports = { SpecialSearchTerm, SearchScope };
