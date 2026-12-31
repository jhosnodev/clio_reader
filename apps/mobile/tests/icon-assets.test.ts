import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ICON_GRID_SIZE, ICON_NAMES, iconRows } from '@clio-reader/icons';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const iconsDir = resolve(__dirname, '../assets/icons');
const map = readFileSync(resolve(__dirname, '../src/components/icon-assets.ts'), 'utf8');

async function rowsFromPng(name: string): Promise<string[]> {
  const { data, info } = await sharp(resolve(iconsDir, `${name}.png`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const cell = info.width / ICON_GRID_SIZE;
  return Array.from({ length: ICON_GRID_SIZE }, (_, y) =>
    Array.from({ length: ICON_GRID_SIZE }, (_, x) => {
      const pixel = (y + 0.5) * cell * info.width + (x + 0.5) * cell;
      return (data[pixel * 4 + 3] ?? 0) > 127 ? '#' : '.';
    }).join(''),
  );
}

describe('mobile icon assets', () => {
  it('has one PNG per shared icon and nothing else', () => {
    const files = readdirSync(iconsDir).map((file) => file.replace(/\.png$/, ''));
    expect(files.sort()).toEqual([...ICON_NAMES].sort());
  });

  it.each(ICON_NAMES)('%s matches the shared grid', async (name) => {
    expect(map).toContain(`assets/icons/${name}.png`);
    expect(await rowsFromPng(name)).toEqual(iconRows(name));
  });
});
