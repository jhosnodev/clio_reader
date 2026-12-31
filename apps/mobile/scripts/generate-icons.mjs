import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICON_GRID_SIZE, ICON_NAMES, iconRows } from '@clio-reader/icons';
import { format, resolveConfig } from 'prettier';
import sharp from 'sharp';

/* 192 px es múltiplo de 16, 24, 32, 48 y 96: los píxeles caen enteros en pantallas 1x, 2x y 4x. */
const PNG_SIZE = 192;

const mobileDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = resolve(mobileDir, 'assets/icons');
const mapFile = resolve(mobileDir, 'src/components/icon-assets.ts');

rmSync(iconsDir, { recursive: true, force: true });
mkdirSync(iconsDir, { recursive: true });

for (const name of ICON_NAMES) {
  const pixels = Buffer.alloc(ICON_GRID_SIZE * ICON_GRID_SIZE * 4, 255);
  [...iconRows(name).join('')].forEach((cell, index) => {
    pixels[index * 4 + 3] = cell === '#' ? 255 : 0;
  });
  const png = await sharp(pixels, {
    raw: { width: ICON_GRID_SIZE, height: ICON_GRID_SIZE, channels: 4 },
  })
    .resize(PNG_SIZE, PNG_SIZE, { kernel: 'nearest' })
    .png({ palette: true })
    .toBuffer();
  writeFileSync(resolve(iconsDir, `${name}.png`), png);
}

const variable = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()) + 'Icon';
const source = `/* Generado por scripts/generate-icons.mjs: no lo edites a mano. */
import type { ImageSourcePropType } from 'react-native';
import type { IconName } from '@clio-reader/icons';
${ICON_NAMES.map((name) => `import ${variable(name)} from '../../assets/icons/${name}.png';`).join('\n')}

export const ICON_ASSETS: Record<IconName, ImageSourcePropType> = {
${ICON_NAMES.map((name) => `  '${name}': ${variable(name)},`).join('\n')}
};
`;
writeFileSync(
  mapFile,
  await format(source, { ...(await resolveConfig(mapFile)), filepath: mapFile }),
);
console.log('wrote', ICON_NAMES.length, 'icons');
