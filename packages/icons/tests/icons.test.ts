import { describe, expect, it } from 'vitest';

import {
  ICON_GRID_SIZE,
  ICON_NAMES,
  iconPath,
  iconRows,
  iconSvg,
  isIconName,
} from '../src/index.js';

describe('icon grids', () => {
  it.each(ICON_NAMES)('%s fills a 16 × 16 grid with only # and .', (name) => {
    const rows = iconRows(name);
    expect(rows).toHaveLength(ICON_GRID_SIZE);
    for (const row of rows) expect(row).toMatch(/^[#.]{16}$/);
    expect(rows.join('')).toContain('#');
  });

  it('has no two identical icons', () => {
    const drawings = ICON_NAMES.map((name) => iconRows(name).join());
    expect(new Set(drawings).size).toBe(ICON_NAMES.length);
  });
});

describe('iconPath', () => {
  it('draws one rectangle per run of pixels', () => {
    expect(iconPath('minus')).toBe('M2 7h12v1h-12zM2 8h12v1h-12z');
  });
});

describe('iconSvg', () => {
  it('takes the text color and hides itself from screen readers', () => {
    const svg = iconSvg('search', 32);
    expect(svg).toContain('width="32"');
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('aria-hidden="true"');
  });
});

describe('isIconName', () => {
  it('rejects unknown and inherited names', () => {
    expect(isIconName('zen')).toBe(true);
    expect(isIconName('nope')).toBe(false);
    expect(isIconName('toString')).toBe(false);
  });
});
