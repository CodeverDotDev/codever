export type Scope = 'pinned' | 'history' | 'read-later' | 'favorites';

export const SCOPES: Scope[] = ['pinned', 'history', 'read-later', 'favorites'];

const scopeTokenPattern = (scope: string) =>
  new RegExp(`(^|\\s)in:${scope}(?=\\s|$)`, 'gi');

const collapseSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Scopes whose `in:` token appears in the text, in chip order. */
export function activeScopes(text: string | null | undefined): Scope[] {
  const value = text ?? '';
  return SCOPES.filter((scope) => scopeTokenPattern(scope).test(value));
}

/** Appends ` in:<scope>`, or removes every occurrence of that token. */
export function toggleScope(
  text: string | null | undefined,
  scope: Scope
): string {
  const value = text ?? '';
  if (activeScopes(value).includes(scope)) {
    return collapseSpaces(value.replace(scopeTokenPattern(scope), ' '));
  }
  return collapseSpaces(`${value} in:${scope}`);
}

export interface ScopeSuggestions {
  scopes: Scope[];
  /** True once `in:` is typed, so the first suggestion can be preselected. */
  typed: boolean;
  start: number;
  end: number;
}

/** Scopes completing the `in`/`in:…` word at the cursor, minus active ones. */
export function scopeSuggestionsAt(
  text: string | null | undefined,
  cursor: number
): ScopeSuggestions {
  const value = text ?? '';
  const at = Math.min(Math.max(cursor, 0), value.length);
  const start = at === 0 ? 0 : value.lastIndexOf(' ', at - 1) + 1;
  const nextSpace = value.indexOf(' ', at);
  const end = nextSpace === -1 ? value.length : nextSpace;
  const word = value.slice(start, end).toLowerCase();
  const typed = word.startsWith('in:');
  if (word !== 'in' && !typed) {
    return { scopes: [], typed: false, start, end };
  }
  const active = activeScopes(value);
  const scopes = SCOPES.filter(
    (scope) =>
      `in:${scope}`.startsWith(word) &&
      `in:${scope}` !== word &&
      !active.includes(scope)
  );
  return { scopes, typed, start, end };
}

/** Replaces the suggested word with `in:<scope> `; returns the new cursor. */
export function insertScopeAt(
  text: string | null | undefined,
  suggestions: Pick<ScopeSuggestions, 'start' | 'end'>,
  scope: Scope
): { text: string; cursor: number } {
  const value = text ?? '';
  const before = value.slice(0, suggestions.start);
  const after = value.slice(suggestions.end);
  const rest = after.startsWith(' ') ? after : ` ${after}`;
  const token = `in:${scope}`;
  return {
    text: `${before}${token}${rest}`,
    cursor: before.length + token.length + 1,
  };
}

export const scopeSuggestionId = (scope: Scope) => `search-suggestion-${scope}`;
