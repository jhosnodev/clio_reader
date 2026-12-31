import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const assetsDir = resolve(__dirname, '../assets');
const sourceIcon = resolve(__dirname, '../../desktop/resources/icons/512x512.png');
mkdirSync(assetsDir, { recursive: true });

async function loadSource() {
  return sharp(sourceIcon).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

async function extractGlyph({ data, info }) {
  const { width, height, channels } = info;
  const at = (x, y) => {
    const i = (y * width + x) * channels;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const bg = at(0, Math.floor(height / 2));
  let fg = bg;
  let maxDistance = -1;
  for (let i = 0; i < data.length; i += channels) {
    if (data[i + 3] < 250) continue;
    const dr = data[i] - bg[0];
    const dg = data[i + 1] - bg[1];
    const db = data[i + 2] - bg[2];
    const distance = dr * dr + dg * dg + db * db;
    if (distance > maxDistance) {
      maxDistance = distance;
      fg = [data[i], data[i + 1], data[i + 2]];
    }
  }
  const threshold = Math.sqrt(maxDistance) * 0.3;
  const glyph = Buffer.alloc(width * height * 4);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let p = 0; p < width * height; p++) {
    const i = p * channels;
    if (data[i + 3] < 250) continue;
    const dr = data[i] - bg[0];
    const dg = data[i + 1] - bg[1];
    const db = data[i + 2] - bg[2];
    if (Math.sqrt(dr * dr + dg * dg + db * db) <= threshold) continue;
    glyph[i] = fg[0];
    glyph[i + 1] = fg[1];
    glyph[i + 2] = fg[2];
    glyph[i + 3] = 255;
    const x = p % width;
    const y = Math.floor(p / width);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const bbox = { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  const png = await sharp(glyph, { raw: { width, height, channels: 4 } })
    .extract(bbox)
    .png()
    .toBuffer();
  return { png, bbox };
}

async function glyphOnCanvas(glyphPng, glyphBbox, canvasSize, widthRatio) {
  const targetWidth = Math.round(canvasSize * widthRatio);
  const targetHeight = Math.max(1, Math.round((glyphBbox.height * targetWidth) / glyphBbox.width));
  const resized = await sharp(glyphPng)
    .resize(targetWidth, targetHeight, { kernel: 'lanczos3' })
    .png()
    .toBuffer();
  return sharp({
    create: {
      width: canvasSize,
      height: canvasSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
}

const emptyIcons = {
  books:
    '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>',
  notes: '<path d="M4 5h16v11l-4 4H4z"/><path d="M16 20v-4h4"/><path d="M8 9h8M8 13h5"/>',
  bookmarks: '<path d="M6 4h12v16l-6-4-6 4z"/>',
};

function renderLineIcon(paths) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const source = await loadSource();
const { png: glyphPng, bbox } = await extractGlyph(source);

const outputs = [
  ['icon.png', sharp(sourceIcon).resize(1024, 1024, { kernel: 'lanczos3' }).png().toBuffer()],
  ['adaptive-icon.png', glyphOnCanvas(glyphPng, bbox, 1024, 0.58)],
  ['favicon.png', sharp(sourceIcon).resize(48, 48, { kernel: 'lanczos3' }).png().toBuffer()],
  ['splash.png', glyphOnCanvas(glyphPng, bbox, 1284, 0.55)],
  ...Object.entries(emptyIcons).map(([name, paths]) => [
    `empty-${name}.png`,
    renderLineIcon(paths),
  ]),
];

for (const [name, task] of outputs) {
  writeFileSync(resolve(assetsDir, name), await task);
  console.log('wrote', name);
}
