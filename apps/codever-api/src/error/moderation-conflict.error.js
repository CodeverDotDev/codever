module.exports = class ModerationConflictError extends Error {
  constructor() {
    super('The entry or review has changed. Review it again.');
    this.name = 'ModerationConflictError';
  }
};
