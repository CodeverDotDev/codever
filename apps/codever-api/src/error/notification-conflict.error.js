/**
 * Thrown when the status of a notification doesn't allow a change (mapped to
 * HTTP 409).
 */
class NotificationConflictError extends Error {
  constructor(message) {
    super(message);

    // Maintains proper stack trace for where our error was thrown (only available on V8)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, NotificationConflictError);
    }

    this.name = 'NotificationConflictError';
  }
}

module.exports = NotificationConflictError;
