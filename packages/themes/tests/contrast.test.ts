import { describe, expect, it } from 'vitest';

import {
  AA_CONTRAST,
  PALETTES,
  contrastRatio,
  ensureReadable,
  pickReadable,
  resolvePaletteTokens,
} from '../src/index.js';

describe('contrastRatio', () => {
  it('gives 21 for black on white, in any order', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21);
  });
});

describe('ensureReadable', () => {
  it('keeps a color that already reads', () => {
    expect(ensureReadable('#a9ab3a', '#0b1412')).toBe('#a9ab3a');
  });

  it('darkens on light backgrounds and lightens on dark ones', () => {
    expect(ensureReadable('#8a6d12', '#eceee9')).not.toBe('#8a6d12');
    expect(contrastRatio(ensureReadable('#8a6d12', '#eceee9'), '#eceee9')).toBeGreaterThanOrEqual(
      AA_CONTRAST,
    );
    expect(contrastRatio(ensureReadable('#333333', '#000000'), '#000000')).toBeGreaterThanOrEqual(
      AA_CONTRAST,
    );
  });
});

describe('pickReadable', () => {
  it('prefers the first candidate that reads', () => {
    expect(pickReadable(['#ffffff', '#000000'], '#111111')).toBe('#ffffff');
    expect(pickReadable(['#222222', '#ffffff'], '#111111')).toBe('#ffffff');
  });
});

describe('accent on every palette', () => {
  const cases = PALETTES.flatMap((p) =>
    (['dark', 'light'] as const).map((mode) => [p, mode] as const),
  );

  it.each(cases.map(([p, mode]) => [`${p.name} ${mode}`, p, mode] as const))(
    'reads as text and as a button in %s',
    (_, palette, mode) => {
      const tokens = resolvePaletteTokens(palette, mode);
      const background = tokens['ink-950']!;
      const accent = ensureReadable(tokens['gold']!, background);
      const onAccent = pickReadable([tokens['on-gold']!, background, '#ffffff'], accent);
      expect(contrastRatio(accent, background)).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(onAccent, accent)).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(tokens['tx']!, background)).toBeGreaterThanOrEqual(AA_CONTRAST);
    },
  );
});
