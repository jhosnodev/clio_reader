import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AA_CONTRAST, contrastRatio } from '@clio-reader/themes';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, 'reader.css'), 'utf8');

function sheetColor(theme: string, token: string): string {
  const block =
    new RegExp(`\\.reader\\[data-theme='${theme}'\\] \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  return new RegExp(`--${token}: (#[0-9a-f]{6});`).exec(block)?.[1] ?? '';
}

describe('reading sheet', () => {
  it.each(['paper', 'sepia', 'night'])('%s is legible whatever the app palette', (theme) => {
    const background = sheetColor(theme, 'read-bg');
    for (const token of ['read-tx', 'read-tx-lo']) {
      expect(contrastRatio(sheetColor(theme, token), background)).toBeGreaterThanOrEqual(
        AA_CONTRAST,
      );
    }
  });

  it.each(['Fraunces', 'Hanken Grotesk'])('ships the %s font it asks for', (family) => {
    const fonts = readFileSync(resolve(__dirname, 'reading-fonts.css'), 'utf8');
    expect(fonts).toContain(`font-family: '${family}'`);
    expect(css).toContain("@import './reading-fonts.css'");
  });
});
