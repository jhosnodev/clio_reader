import { describe, expect, it } from 'vitest';

import { LOCALES } from '../src/content.mjs';
import { releaseHighlights, renderMarkdown } from '../src/markdown.mjs';
import { normalizeReleases, sampleReleases } from '../src/releases.mjs';
import { pageUrl, renderPage, renderSitemap } from '../src/template.mjs';

const releases = sampleReleases();
const render = (lang, list = releases) =>
  renderPage({ lang, releases: list, asset: (name) => `assets/${name}` });

function shape(value) {
  if (Array.isArray(value)) return value.map(shape);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]));
  }
  return typeof value;
}

describe('content', () => {
  it('has the same texts in both languages', () => {
    expect(shape(LOCALES.es)).toEqual(shape(LOCALES.en));
  });

  it.each(Object.entries(LOCALES))(
    'keeps %s metadata short enough for search results',
    (_, copy) => {
      expect(copy.title.length).toBeLessThanOrEqual(60);
      expect(copy.description.length).toBeLessThanOrEqual(155);
    },
  );
});

describe.each(Object.keys(LOCALES))('page in %s', (lang) => {
  const html = render(lang);

  it('describes the app in its only h1', () => {
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain(`<h1>${LOCALES[lang].h1}</h1>`);
  });

  it('declares its language, canonical and alternates', () => {
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html).toContain(`rel="canonical" href="${pageUrl(lang)}"`);
    for (const other of ['en', 'es']) {
      expect(html).toContain(`hreflang="${other}" href="${pageUrl(other)}"`);
    }
    expect(html).toContain(`hreflang="x-default" href="${pageUrl('en')}"`);
  });

  it('writes the latest version, its files and the earlier ones in the HTML', () => {
    expect(html).toContain('/releases/download/v0.0.3/Clio.Reader.Setup.0.0.3.exe');
    expect(html).toContain('sudo apt install ./clio-reader_0.0.3_amd64.deb');
    expect(html).toContain('/releases/download/v0.0.1/Clio.Reader-0.0.1.AppImage');
  });

  it('has valid structured data for the latest version', () => {
    const json = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)?.[1] ?? '';
    expect(JSON.parse(json)).toMatchObject({
      '@type': 'SoftwareApplication',
      softwareVersion: '0.0.3',
      url: pageUrl(lang),
    });
  });

  it('gives every image a size and an alt', () => {
    for (const [image] of html.matchAll(/<img[^>]*>/g)) {
      expect(image).toMatch(/ width="\d+" height="\d+"/);
      expect(image).toContain(' alt="');
    }
  });

  it('has a target for every link inside the page', () => {
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
  });
});

describe('releases', () => {
  const release = (tag, date, assets, extra = {}) => ({
    tag_name: tag,
    published_at: date,
    assets: assets.map((name) => ({
      name,
      size: 1,
      browser_download_url: `https://github.com/jhosnodev/clio_reader/releases/download/${tag}/${name}`,
    })),
    ...extra,
  });

  it('keeps published versions with desktop files, newest first', () => {
    const list = normalizeReleases([
      release('v1.0.0', '2026-01-01T00:00:00Z', ['a.exe']),
      release('v1.2.0', '2026-03-01T00:00:00Z', ['a.deb']),
      release('v1.1.0', '2026-02-01T00:00:00Z', ['a.apk']),
      release('v2.0.0', '2026-04-01T00:00:00Z', ['a.exe'], { draft: true }),
      release('v2.1.0', '2026-04-02T00:00:00Z', ['a.exe'], { prerelease: true }),
    ]);
    expect(list.map(({ tag }) => tag)).toEqual(['v1.2.0', 'v1.0.0']);
  });

  it('ignores files hosted somewhere else', () => {
    const odd = release('v1.0.0', '2026-01-01T00:00:00Z', ['a.exe', 'a.deb']);
    odd.assets[0].browser_download_url = 'https://example.com/a.exe';
    expect(normalizeReleases([odd])[0].files.windows).toBeNull();
  });

  it('renders a page when a version lacks some files', () => {
    const list = normalizeReleases([release('v1.0.0', '2026-01-01T00:00:00Z', ['a.deb'])]);
    const html = render('es', list);
    expect(html).toContain(LOCALES.es.files.missing);
    expect(html).not.toContain('id="history"');
  });
});

describe('renderMarkdown', () => {
  it('starts headings at h3 and groups list items', () => {
    expect(renderMarkdown('## Título\n- **uno**\n- `dos`\n\ntexto')).toBe(
      '<h3>Título</h3>\n<ul><li><strong>uno</strong></li><li><code>dos</code></li></ul>\n<p>texto</p>',
    );
  });

  it('escapes HTML and only links to https', () => {
    expect(renderMarkdown('<img onerror=x> [a](javascript:x)')).toBe(
      '<p>&lt;img onerror=x&gt; [a](javascript:x)</p>',
    );
  });
});

describe('releaseHighlights', () => {
  it('keeps features and fixes without their commit prefixes', () => {
    expect(
      releaseHighlights(
        '- feat(reader): modo `Zen`\n- fix: cierre <b>\n- docs: notas\n- Linux: AppImage',
      ),
    ).toEqual({ feat: ['Modo <code>Zen</code>'], fix: ['Cierre &lt;b&gt;'] });
  });

  it('falls back to the full notes when there are no commits in them', () => {
    expect(render('es')).toContain('<h3>Datos de ejemplo</h3>');
  });
});

describe('sitemap', () => {
  it('lists both languages', () => {
    const xml = renderSitemap(releases[0]);
    for (const lang of ['en', 'es']) expect(xml).toContain(`<loc>${pageUrl(lang)}</loc>`);
  });
});
