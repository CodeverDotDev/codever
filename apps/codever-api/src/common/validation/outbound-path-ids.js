const ValidationError = require('../../error/validation.error');

/**
 * IDs that end up in the path of a request to another service must have
 * their expected format, so a value like "../other" can't change which
 * endpoint is called.
 */

const KEYCLOAK_USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STACKOVERFLOW_QUESTION_ID_PATTERN = /^[1-9][0-9]{0,11}$/;

/** @returns {string} the Keycloak user ID (a UUID) */
function validKeycloakUserId(userId) {
  if (typeof userId !== 'string' || !KEYCLOAK_USER_ID_PATTERN.test(userId)) {
    throw new ValidationError('Invalid user id', [
      'The user id must be a Keycloak user id (UUID)',
    ]);
  }
  return userId.toLowerCase();
}

/** @returns {number} the Stack Overflow question ID */
function validStackoverflowQuestionId(questionId) {
  const value = String(questionId);
  if (!STACKOVERFLOW_QUESTION_ID_PATTERN.test(value)) {
    throw new ValidationError('Invalid Stack Overflow question id', [
      'The Stack Overflow question id must be a positive number',
    ]);
  }
  return Number(value);
}

module.exports = { validKeycloakUserId, validStackoverflowQuestionId };
