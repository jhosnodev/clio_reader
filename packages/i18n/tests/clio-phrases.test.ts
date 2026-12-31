import { describe, expect, it } from 'vitest';

import { CLIO_PHRASES, SUPPORTED_LOCALES, nextPhraseIndex, toDigicode } from '../src/index.js';

describe('CLIO_PHRASES', () => {
  it.each(SUPPORTED_LOCALES)('has 50 different phrases in %s', (locale) => {
    expect(CLIO_PHRASES[locale]).toHaveLength(50);
    expect(new Set(CLIO_PHRASES[locale]).size).toBe(50);
  });
});

describe('toDigicode', () => {
  it('leaves only what the font can draw', () => {
    expect(toDigicode('Yo velo. Tú lee.')).toBe('Yo velo Tu lee');
    expect(toDigicode('Sigue la señal')).toBe('Sigue la senal');
  });

  it.each(SUPPORTED_LOCALES)('turns every %s phrase into plain letters', (locale) => {
    for (const phrase of CLIO_PHRASES[locale]) expect(toDigicode(phrase)).toMatch(/^[A-Za-z ]+$/);
  });
});

describe('nextPhraseIndex', () => {
  it('never repeats the previous phrase and covers all the others', () => {
    const seen = [0, 0.3, 0.6, 0.99].map((value) => nextPhraseIndex(2, 5, () => value));
    expect(seen).toEqual([0, 1, 3, 4]);
  });

  it('can pick any phrase the first time', () => {
    expect(nextPhraseIndex(null, 5, () => 0.5)).toBe(2);
    expect(nextPhraseIndex(0, 1, () => 0.5)).toBe(0);
  });
});
