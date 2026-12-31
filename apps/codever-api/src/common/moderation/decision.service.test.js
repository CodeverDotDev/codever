const { validate } = require('./decision.service');
const ValidationError = require('../../error/validation.error');

const input = {
  classification: 'off_topic',
  action: 'unpublish',
  revision: 'a'.repeat(64),
  rationale: ' Not a developer resource ',
};

test.each([
  { action: 'delete' },
  { action: 'keep' },
  { classification: 'legitimate' },
  { adminId: 'forged' },
  { rationale: ' ' },
  { rationale: undefined },
  { ownerMessage: 'x'.repeat(501) },
  { ownerMessage: false },
  { action: 'delete', classification: 'spam', ownerMessage: 'msg' },
  { action: 'keep', classification: 'legitimate', ownerMessage: '' },
  { classification: 'other' },
  { revision: null },
  { caseId: null },
])('rejects invalid or forged decisions: %p', (changes) => {
  expect(() => validate({ ...input, ...changes }, false)).toThrow(
    ValidationError
  );
});

test('direct decision requires an explicit case reference, independent of optional text', () => {
  expect(() => validate(input, true)).toThrow(ValidationError);
  const direct = { ...input, caseId: null };
  expect(validate({ ...direct, ownerMessage: ' ' }, true)).toEqual({
    action: 'unpublish',
    classification: 'off_topic',
    rationale: 'Not a developer resource',
  });
  const text = 'a'.repeat(500);
  expect(
    validate({ ...direct, ownerMessage: ` ${text} ` }, true).ownerMessage
  ).toBe(text);
});
