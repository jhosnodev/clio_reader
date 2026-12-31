import { describe, expect, it } from 'vitest';

import { buildPaletteCss, getPalette, PALETTES, PALETTE_IDS } from '../src/index.js';

describe('palettes', () => {
  it('exposes 10 palettes with unique ids', () => {
    expect(PALETTES).toHaveLength(10);
    expect(new Set(PALETTE_IDS).size).toBe(10);
    expect(PALETTE_IDS).toContain('clio-3');
  });

  it('falls back to the first palette on unknown ids', () => {
    expect(getPalette('nope').id).toBe(PALETTES[0]!.id);
    expect(getPalette('clio-5').name).toBe('Purple');
  });
});

describe('buildPaletteCss', () => {
  it('emits dark tokens for dark mode', () => {
    const css = buildPaletteCss('clio-5', 'dark');
    expect(css).toContain('--gold:#c9a24b');
    expect(css).toContain('--gold-rgb:');
    expect(css).toContain('--mark-rgb:');
    expect(css).toContain('--ink-950:');
  });

  it('merges light defaults with dark rgb decompositions for light mode', () => {
    const css = buildPaletteCss('clio-3', 'light');
    expect(css).toContain('--read-bg:#f4efe4');
    expect(css).toContain('--gold-rgb:');
    const palette = getPalette('clio-3');
    expect(css).toContain(`--gold-rgb:${palette.dark['gold-rgb']}`);
  });
});
