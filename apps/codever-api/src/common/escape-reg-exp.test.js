const { escapeRegExp } = require('./escape-reg-exp');

describe('escapeRegExp', () => {
  it('leaves plain text unchanged', () => {
    expect(escapeRegExp('github')).toBe('github');
  });

  it('escapes every regular expression special character', () => {
    expect(escapeRegExp('.*+?^${}()|[]\\')).toBe(
      '\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\'
    );
  });

  it('makes the result match the input literally', () => {
    const regExp = new RegExp(escapeRegExp('example.com'), 'i');
    expect(regExp.test('https://EXAMPLE.com/a')).toBe(true);
    expect(regExp.test('https://exampleXcom/a')).toBe(false);
  });

  it('turns a catastrophic backtracking pattern into literal text', () => {
    const regExp = new RegExp(escapeRegExp('(a+)+$'));
    expect(regExp.source).toBe('\\(a\\+\\)\\+\\$');
    expect(regExp.test('a'.repeat(5000) + '!')).toBe(false);
  });

  it('converts input that is not a string', () => {
    expect(escapeRegExp(['a.b', 'c'])).toBe('a\\.b,c');
  });
});
