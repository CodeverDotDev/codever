/**
 * Thrown when a link check can't be started, or a link can't be changed
 * because another bookmark has it (mapped to HTTP 409).
 */
class LinkCheckConflictError extends Error {
  constructor(message) {
    super(message);

    // Maintains proper stack trace for where our error was thrown (only available on V8)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, LinkCheckConflictError);
    }

    this.name = 'LinkCheckConflictError';
  }
}

module.exports = LinkCheckConflictError;
