const ValidationError = require('../../error/validation.error');
const {
  validKeycloakUserId,
  validStackoverflowQuestionId,
} = require('./outbound-path-ids');

describe('outbound path ids', () => {
  describe('validKeycloakUserId', () => {
    it('accepts a UUID', () => {
      expect(validKeycloakUserId('27CA87C9-6242-4036-99d6-90b59ba74427')).toBe(
        '27ca87c9-6242-4036-99d6-90b59ba74427'
      );
    });

    it.each([
      undefined,
      '',
      '../../clients',
      '27ca87c9-6242-4036-99d6-90b59ba74427/role-mappings',
      '27ca87c9-6242-4036-99d6-90b59ba74427?x=1',
      'mock',
    ])('rejects %p', (userId) => {
      expect(() => validKeycloakUserId(userId)).toThrow(ValidationError);
    });
  });

  describe('validStackoverflowQuestionId', () => {
    it('returns the id as a number', () => {
      expect(validStackoverflowQuestionId('11227809')).toBe(11227809);
      expect(validStackoverflowQuestionId(42)).toBe(42);
    });

    it.each([
      undefined,
      '',
      '0',
      '-1',
      '1.5',
      '123abc',
      '123/answers',
      '../../users',
      '1234567890123',
    ])('rejects %p', (questionId) => {
      expect(() => validStackoverflowQuestionId(questionId)).toThrow(
        ValidationError
      );
    });
  });
});
