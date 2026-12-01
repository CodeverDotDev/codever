import { describe, expect, it } from 'vitest';

import {
  activeScopes,
  insertScopeAt,
  scopeSuggestionsAt,
  toggleScope,
} from './search-scope-chips';

describe('search scope chips', () => {
  describe('activeScopes', () => {
    it('returns the scopes present in the text, in chip order', () => {
      expect(activeScopes('in:read-later react in:pinned')).toEqual([
        'pinned',
        'read-later',
      ]);
    });

    it('matches whole tokens only, ignoring case', () => {
      expect(activeScopes('IN:History')).toEqual(['history']);
      expect(activeScopes('in:pinnedx xin:history in:')).toEqual([]);
    });

    it('recognises the favorites token', () => {
      expect(activeScopes('in:favorites react in:pinned')).toEqual([
        'pinned',
        'favorites',
      ]);
    });

    it('handles empty values', () => {
      expect(activeScopes('')).toEqual([]);
      expect(activeScopes(null)).toEqual([]);
    });
  });

  describe('toggleScope', () => {
    it('appends a missing token', () => {
      expect(toggleScope('react', 'history')).toBe('react in:history');
      expect(toggleScope('', 'pinned')).toBe('in:pinned');
      expect(toggleScope('react  ', 'pinned')).toBe('react in:pinned');
      expect(toggleScope('react', 'favorites')).toBe('react in:favorites');
      expect(toggleScope('react in:favorites', 'favorites')).toBe('react');
    });

    it('removes every occurrence of a present token', () => {
      expect(toggleScope('react in:history in:pinned', 'history')).toBe(
        'react in:pinned'
      );
      expect(toggleScope('in:history a in:HISTORY b', 'history')).toBe('a b');
    });
  });

  describe('scopeSuggestionsAt', () => {
    it('suggests all scopes for "in" and "in:" at the cursor', () => {
      expect(scopeSuggestionsAt('react in', 8)).toEqual({
        scopes: ['pinned', 'history', 'read-later', 'favorites'],
        typed: false,
        start: 6,
        end: 8,
      });
      expect(scopeSuggestionsAt('in:', 3).typed).toBe(true);
    });

    it('narrows by prefix and skips scopes already in the text', () => {
      expect(scopeSuggestionsAt('in:p', 4).scopes).toEqual(['pinned']);
      expect(scopeSuggestionsAt('in:f', 4).scopes).toEqual(['favorites']);
      expect(scopeSuggestionsAt('in:pinned in:', 13).scopes).toEqual([
        'history',
        'read-later',
        'favorites',
      ]);
    });

    it('uses the word at the cursor, not the end of the text', () => {
      expect(scopeSuggestionsAt('in:h react', 4)).toEqual({
        scopes: ['history'],
        typed: true,
        start: 0,
        end: 4,
      });
    });

    it('suggests nothing for other words or complete tokens', () => {
      expect(scopeSuggestionsAt('inbox', 5).scopes).toEqual([]);
      expect(scopeSuggestionsAt('in:pinned', 9).scopes).toEqual([]);
      expect(scopeSuggestionsAt('', 0).scopes).toEqual([]);
    });
  });

  describe('insertScopeAt', () => {
    it('replaces the word and puts the cursor after the token', () => {
      expect(
        insertScopeAt('react in:p', { start: 6, end: 10 }, 'pinned')
      ).toEqual({ text: 'react in:pinned ', cursor: 16 });
      expect(
        insertScopeAt('in:h react', { start: 0, end: 4 }, 'history')
      ).toEqual({ text: 'in:history react', cursor: 11 });
    });
  });
});
