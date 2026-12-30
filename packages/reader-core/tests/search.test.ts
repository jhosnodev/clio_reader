import { describe, expect, it } from 'vitest';
import {
  MIN_SEARCH_QUERY_LENGTH,
  findTextMatches,
  isSearchableQuery,
  normalizeSearchQuery,
} from '../src/search.js';

describe('normalizeSearchQuery', () => {
  it('folds case, accents and inner whitespace', () => {
    expect(normalizeSearchQuery('  Canción   Á  ')).toBe('cancion a');
  });
});

describe('isSearchableQuery', () => {
  it(`requires at least ${MIN_SEARCH_QUERY_LENGTH} meaningful characters`, () => {
    expect(isSearchableQuery('a')).toBe(false);
    expect(isSearchableQuery('   ')).toBe(false);
    expect(isSearchableQuery('ab')).toBe(true);
  });
});

describe('findTextMatches', () => {
  const text = 'The Cheshire Cat grinned. "Cheshire-Puss," she began. A cheshire smile.';

  it('finds every case-insensitive occurrence with source offsets', () => {
    const matches = findTextMatches(text, 'cheshire');
    expect(matches).toHaveLength(3);
    for (const m of matches) {
      expect(text.slice(m.start, m.end).toLowerCase()).toBe('cheshire');
      expect(m.match).toBe(text.slice(m.start, m.end));
    }
  });

  it('matches regardless of accents and maps offsets to the original text', () => {
    const source = 'Llegó la canción. Una CANCION más.';
    const matches = findTextMatches(source, 'canción');
    expect(matches.map((m) => m.match)).toEqual(['canción', 'CANCION']);
  });

  it('keeps offsets aligned when the source has decomposed accents', () => {
    const decomposed = 'café y cafe';
    const matches = findTextMatches(decomposed, 'café');
    expect(matches).toHaveLength(2);
    expect(matches[0]!.match).toBe('café');
    expect(matches[1]!.match).toBe('cafe');
  });

  it('builds collapsed context around each match', () => {
    const [first] = findTextMatches('one\n\n two   three four', 'three', { contextLength: 8 });
    expect(first!.before).toBe('two ');
    expect(first!.match).toBe('three');
    expect(first!.after).toBe(' four');
  });

  it('trims context to whole words when it is cut', () => {
    const [first] = findTextMatches('alpha beta gamma TARGET delta epsilon zeta', 'target', {
      contextLength: 9,
    });
    expect(first!.before).toBe('gamma ');
    expect(first!.after).toBe(' delta');
  });

  it('respects maxMatches', () => {
    expect(findTextMatches(text, 'cheshire', { maxMatches: 2 })).toHaveLength(2);
  });

  it('returns nothing for short or missing queries', () => {
    expect(findTextMatches(text, 'c')).toEqual([]);
    expect(findTextMatches(text, 'dodo')).toEqual([]);
  });
});
