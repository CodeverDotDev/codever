/**
 * Thrown when a copyable-field reorder does not contain exactly the stored
 * fields of the entry, e.g. after an edit in another tab (mapped to HTTP 409).
 */
class CopyableFieldsConflictError extends Error {
  constructor(message) {
    super(message);

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, CopyableFieldsConflictError);
    }

    this.name = 'CopyableFieldsConflictError';
  }
}

module.exports = CopyableFieldsConflictError;
