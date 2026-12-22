/**
 * Escapes the characters that have a meaning in a regular expression, so
 * user input can be matched literally ("example.com" matches only that
 * text). Building a RegExp from raw input would let a crafted pattern such
 * as "(a+)+$" make MongoDB backtrack for a very long time (ReDoS).
 *
 * @param {unknown} text the user input; anything that is not a string is
 *   converted with String()
 * @returns {string}
 */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegExp };
