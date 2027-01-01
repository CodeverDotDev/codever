module.exports = class EntryNotPublicError extends Error {
  constructor() {
    super('The entry is no longer public. Nothing was saved.');
    this.name = 'EntryNotPublicError';
  }
};
