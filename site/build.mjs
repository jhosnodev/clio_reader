/**
 * Genera la web en `site/dist`: una página por idioma con las versiones ya escritas en el HTML.
 *   node site/build.mjs            lee GitHub Releases
 *   node site/build.mjs --sample   usa datos de ejemplo, sin red
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LOCALES } from './src/content.mjs';
import { fetchReleases, sampleReleases } from './src/releases.mjs';
import { renderPage, renderSitemap } from './src/template.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const codex = resolve(here, '../apps/desktop/src/assets/codex');
const output = join(here, 'dist');
const assets = join(output, 'assets');

const SHARED_ASSETS = [
  ...['barco', 'columna', 'gato', 'molino', 'seta', 'tormenta'].map((n) => `covers/${n}.png`),
  'fonts/jacquard-24-latin.woff2',
  'fonts/jacquard-24-OFL.txt',
  'fonts/jersey-15-latin.woff2',
  'fonts/jersey-15-OFL.txt',
  'fonts/digicode.ttf',
];

async function copyAssets() {
  await cp(join(here, 'src/assets'), assets, { recursive: true });
  for (const path of SHARED_ASSETS) await cp(join(codex, path), join(assets, path.split('/')[1]));
  for (const name of ['styles.css', 'main.js'])
    await cp(join(here, 'src', name), join(assets, name));
}

/** Añade el hash del contenido para que el navegador no use una copia vieja. */
async function assetUrls() {
  const urls = new Map();
  for (const name of await readdir(assets)) {
    const hash = createHash('sha256')
      .update(await readFile(join(assets, name)))
      .digest('hex');
    urls.set(name, `assets/${name}?v=${hash.slice(0, 8)}`);
  }
  return (name) => {
    const url = urls.get(name);
    if (!url) throw new Error(`Falta el recurso ${name}`);
    return name.endsWith('.woff2') ? url.split('?')[0] : url;
  };
}

const releases = process.argv.includes('--sample')
  ? sampleReleases()
  : await fetchReleases(process.env.GITHUB_TOKEN);
if (releases.length === 0) throw new Error('No hay ninguna versión publicada con archivos');

await rm(output, { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await copyAssets();
const asset = await assetUrls();

for (const [lang, { path }] of Object.entries(LOCALES)) {
  await mkdir(join(output, path), { recursive: true });
  await writeFile(join(output, path, 'index.html'), renderPage({ lang, releases, asset }));
}
await writeFile(join(output, 'sitemap.xml'), renderSitemap(releases[0]));
console.log(`site/dist listo con ${releases[0].tag}`);
