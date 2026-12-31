import { PLATFORMS, REPO_URL } from './content.mjs';

const API_URL = 'https://api.github.com/repos/jhosnodev/clio_reader/releases?per_page=30';
const CHECKSUM_FILE = 'SHA256SUMS.txt';

function toAsset(asset) {
  if (!asset?.browser_download_url?.startsWith(`${REPO_URL}/releases/`)) return null;
  return { name: asset.name, size: asset.size, url: asset.browser_download_url };
}

export function normalizeRelease(release) {
  const assets = release.assets ?? [];
  const files = Object.fromEntries(
    PLATFORMS.map(({ id, match }) => [id, toAsset(assets.find((asset) => match(asset.name)))]),
  );
  return {
    tag: release.tag_name,
    version: release.tag_name.replace(/^v/, ''),
    publishedAt: release.published_at,
    url: `${REPO_URL}/releases/tag/${encodeURIComponent(release.tag_name)}`,
    body: release.body ?? '',
    files,
    checksums: toAsset(assets.find((asset) => asset.name === CHECKSUM_FILE)),
  };
}

/** Versiones publicadas con al menos un archivo de escritorio, de la más nueva a la más vieja. */
export function normalizeReleases(list) {
  return list
    .filter((release) => !release.draft && !release.prerelease)
    .map(normalizeRelease)
    .filter((release) => Object.values(release.files).some(Boolean))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function fetchReleases(token) {
  const response = await fetch(API_URL, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) throw new Error(`GitHub Releases respondió ${response.status}`);
  return normalizeReleases(await response.json());
}

export function sampleReleases() {
  const sample = (version, publishedAt, body = '') => ({
    tag_name: `v${version}`,
    published_at: publishedAt,
    body,
    assets: [
      [`Clio.Reader.Setup.${version}.exe`, 97293428],
      [`Clio.Reader-${version}.AppImage`, 124363098],
      [`clio-reader_${version}_amd64.deb`, 80118674],
      [CHECKSUM_FILE, 369],
    ].map(([name, size]) => ({
      name,
      size,
      browser_download_url: `${REPO_URL}/releases/download/v${version}/${name}`,
    })),
  });
  return normalizeReleases([
    sample(
      '0.0.3',
      '2026-01-03T12:00:00Z',
      '## Datos de ejemplo\n\n- **Lector:** esta nota solo sirve para ver el diseño.\n- **Biblioteca:** no es una versión real.',
    ),
    sample('0.0.2', '2026-01-02T12:00:00Z'),
    sample('0.0.1', '2026-01-01T12:00:00Z'),
  ]);
}
