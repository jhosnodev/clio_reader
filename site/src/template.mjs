import { GLYPHS } from '../../packages/icons/src/glyphs.ts';
import { LOCALES, PLATFORMS, REPO_URL, SITE_URL } from './content.mjs';
import { escapeHtml, releaseHighlights, renderMarkdown } from './markdown.mjs';

const LAB_URL = 'https://jhosno.dev/';
const HIGHLIGHT_COLORS = ['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c', '#c084fc'];
const FALLBACK_FILES = {
  windows: 'Clio.Reader.Setup.exe',
  appimage: 'Clio.Reader.AppImage',
  deb: 'clio-reader_amd64.deb',
};

export function pageUrl(lang) {
  return SITE_URL + LOCALES[lang].path;
}

export function toDigicode(text) {
  return text
    .normalize('NFD')
    .replace(/[^A-Za-z ]/g, '')
    .replace(/ +/g, ' ')
    .trim();
}

function icon(name, size = 16) {
  const path = GLYPHS[name]
    .trim()
    .split('\n')
    .flatMap((row, y) =>
      [...row.matchAll(/#+/g)].map(
        (run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`,
      ),
    )
    .join('');
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`;
}

function formatDate(iso, copy) {
  return new Date(iso).toLocaleDateString(copy.dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatSize(bytes, copy) {
  const megabytes = (bytes / (1024 * 1024)).toLocaleString(copy.dateLocale, {
    maximumFractionDigits: 0,
  });
  return `${megabytes} MB`;
}

function structuredData(lang, copy, latest) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Clio Reader',
    url: pageUrl(lang),
    description: copy.description,
    inLanguage: ['en', 'es'],
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows, Linux',
    softwareVersion: latest.version,
    dateModified: latest.publishedAt,
    releaseNotes: latest.url,
    downloadUrl: `${pageUrl(lang)}#files`,
    screenshot: `${SITE_URL}assets/reader-${lang}.webp`,
    image: `${SITE_URL}assets/og-${lang}.png`,
    license: 'https://opensource.org/license/mit',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'Jhosno Hernández', url: LAB_URL },
    sameAs: [REPO_URL],
  };
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

function head(lang, copy, latest, asset) {
  const alternates = Object.keys(LOCALES)
    .map((other) => `<link rel="alternate" hreflang="${other}" href="${pageUrl(other)}" />`)
    .join('\n    ');
  const otherLocale = LOCALES[copy.switchTo.lang].ogLocale;
  const image = `${SITE_URL}assets/og-${lang}.png`;
  return `<meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(copy.title)}</title>
    <meta name="description" content="${escapeHtml(copy.description)}" />
    <link rel="canonical" href="${pageUrl(lang)}" />
    ${alternates}
    <link rel="alternate" hreflang="x-default" href="${pageUrl('en')}" />
    <meta name="theme-color" content="#f4efe4" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Clio Reader" />
    <meta property="og:title" content="${escapeHtml(copy.title)}" />
    <meta property="og:description" content="${escapeHtml(copy.description)}" />
    <meta property="og:url" content="${pageUrl(lang)}" />
    <meta property="og:locale" content="${copy.ogLocale}" />
    <meta property="og:locale:alternate" content="${otherLocale}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(copy.ogAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/svg+xml" href="${asset('mark.svg')}" />
    <link rel="preload" as="font" type="font/woff2" href="${asset('jersey-15-latin.woff2')}" crossorigin />
    <link rel="preload" as="font" type="font/woff2" href="${asset('jacquard-24-latin.woff2')}" crossorigin />
    <link rel="stylesheet" href="${asset('styles.css')}" />
    <script defer src="${asset('main.js')}"></script>
    <script type="application/ld+json">${structuredData(lang, copy, latest)}</script>`;
}

function sectionHead(id, title, note, middle = '') {
  return `<div class="head">
          <h2 id="${id}-title">${title}</h2>
          <span class="divider" aria-hidden="true"></span>${
            middle ? `${middle}<span class="divider divider--flip" aria-hidden="true"></span>` : ''
          }
          <span class="head__note">${note}</span>
        </div>`;
}

function section(id, title, note, content, middle) {
  return `<section class="section" id="${id}" aria-labelledby="${id}-title">
        ${sectionHead(id, title, note, middle)}
        ${content}
      </section>`;
}

function button(label, href, attributes = '') {
  return `<a class="button" href="${escapeHtml(href)}"${attributes}>${label}</a>`;
}

function hero(copy, latest, asset) {
  const { windows, appimage } = latest.files;
  return `<div class="hero">
      <div class="hero__inner">
        <img class="hill hill--wide" src="${asset('hill.png')}" alt="" width="800" height="96" />
        <img class="hill hill--narrow" src="${asset('hill-mobile.png')}" alt="" width="642" height="90" />
        <div class="stage">
          <img class="signs" src="${asset('signs.png')}" alt="${escapeHtml(copy.signsAlt)}" width="352" height="600" />
          <img class="hill hill--wide" src="${asset('hill-grass.png')}" alt="" width="800" height="96" />
          <img class="clio" src="${asset('clio.png')}" alt="${escapeHtml(copy.clioAlt)}" width="400" height="556" fetchpriority="high" />
        </div>
        <p class="greeting">${copy.greeting}</p>
        <div class="pitch">
          <h1>${copy.h1}</h1>
          <p>${copy.lead}</p>
          <div class="pitch__actions">
            ${button(copy.heroWindows, windows?.url ?? '#files', ' data-os="windows"')}
            ${button(copy.heroLinux, appimage?.url ?? '#files', ' data-os="linux"')}
          </div>
        </div>
      </div>
    </div>`;
}

function shelf({ shelf: copy }, asset) {
  const books = copy.books
    .map(
      ([cover, title, author]) => `<li>
            <img class="pixel" src="${asset(`${cover}.png`)}" alt="" width="144" height="216" loading="lazy" />
            <h3>${title}</h3>
            <p>${author}</p>
          </li>`,
    )
    .join('');
  const [phrase] = copy.phrases;
  const middle = `<button class="phrase" type="button" data-phrases="${escapeHtml(JSON.stringify(copy.phrases))}" data-hint="${copy.phraseHint}" data-next="${copy.phraseNext}" aria-label="${phrase} ${copy.phraseHint}">${toDigicode(phrase)}</button>`;
  return section(
    'shelf',
    copy.title,
    copy.note,
    `<p class="lede">${copy.text}</p>
        <ul class="shelf">${books}</ul>`,
    middle,
  );
}

function read(lang, { read: copy }, asset) {
  const swatches = `<span class="swatches" aria-hidden="true">${HIGHLIGHT_COLORS.map(
    (color) => `<i style="background:${color}"></i>`,
  ).join('')}</span>`;
  const features = copy.features
    .map(
      ([name, title, text]) => `<li>
              ${icon(name, 32)}
              <div><h3>${title}</h3><p>${text}</p>${name === 'highlight' ? swatches : ''}</div>
            </li>`,
    )
    .join('');
  return section(
    'read',
    copy.title,
    copy.note,
    `<div class="read">
          <img class="shot" src="${asset(`reader-${lang}.webp`)}" alt="${escapeHtml(copy.shotAlt)}" width="660" height="680" loading="lazy" />
          <ul class="features">${features}</ul>
        </div>`,
  );
}

function files(copy, latest) {
  const text = copy.files;
  const cards = PLATFORMS.map(({ id }) => {
    const [os, kind, hint, description] = text.platforms[id];
    const file = latest.files[id];
    const action = file
      ? `${button(text.download, file.url, ` aria-label="${text.download} ${kind}, ${os}"`)}
            <p class="card__file">${escapeHtml(file.name)}<br />${formatSize(file.size, copy)}</p>`
      : `<p class="card__file">${text.missing}</p>`;
    return `<article class="card frame" data-platform="${id}">
            <p class="card__os">${os}<span class="chip" hidden>${text.yourSystem}</span></p>
            <h3>${kind}</h3>
            <p class="card__hint">${hint}</p>
            <p class="card__text">${description}</p>
            ${action}
          </article>`;
  }).join('');
  const checksums = latest.checksums
    ? `${text.checksums} <a href="${escapeHtml(latest.checksums.url)}">SHA256SUMS.txt</a>. `
    : '';
  return section(
    'files',
    text.title,
    escapeHtml(text.latest(latest.tag)),
    `<div class="grid">${cards}</div>
        <p class="after">${checksums}${text.noMac}</p>`,
  );
}

function notesBody(text, latest) {
  const highlights = releaseHighlights(latest.body);
  const lists = Object.entries(highlights)
    .filter(([, items]) => items.length > 0)
    .map(
      ([type, items]) =>
        `<h3>${text[type]}</h3><ul lang="es">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`,
    )
    .join('');
  if (lists) return lists;
  const body = renderMarkdown(latest.body);
  return body ? `<div lang="es">${body}</div>` : `<p>${text.empty}</p>`;
}

function notes(copy, latest) {
  const text = copy.notes;
  const language = text.language ? `<p class="notes__language">${text.language}</p>` : '';
  return section(
    'notes',
    text.title,
    text.note,
    `<div class="notes">
          <div class="notes__version">
            <p class="notes__tag">${escapeHtml(latest.tag)}</p>
            <p>${text.published} <time datetime="${escapeHtml(latest.publishedAt)}">${formatDate(latest.publishedAt, copy)}</time></p>
            <p><a href="${escapeHtml(latest.url)}">${text.link}</a>${icon('external')}</p>
            ${language}
          </div>
          <div class="notes__body">${notesBody(text, latest)}</div>
        </div>`,
  );
}

function code(label, command, copyLabel) {
  const copyButton = copyLabel
    ? `<button type="button" class="copy" hidden>${copyLabel}</button>`
    : '';
  return `<div class="code"><p class="code__head"><span>${label}</span>${copyButton}</p><pre><code>${escapeHtml(command)}</code></pre></div>`;
}

function fileNames(latest) {
  return Object.fromEntries(
    PLATFORMS.map(({ id }) => [id, latest.files[id]?.name ?? FALLBACK_FILES[id]]),
  );
}

function install(copy, latest) {
  const text = copy.install;
  const names = fileNames(latest);
  const steps = [
    ['Windows', text.windows, `.\\${names.windows}`],
    ['AppImage', text.appimage, `chmod +x ${names.appimage}\n./${names.appimage}`],
    ['DEB', text.deb, `sudo apt install ./${names.deb}`],
  ]
    .map(
      ([title, [label, help], command]) =>
        `<article class="step"><h3>${title}</h3>${code(label, command, text.copy)}<p>${help}</p></article>`,
    )
    .join('');
  return section('install', text.title, text.note, `<div class="grid">${steps}</div>`);
}

function verify(copy, latest) {
  const text = copy.verify;
  const names = fileNames(latest);
  return section(
    'verify',
    text.title,
    text.note,
    `<div class="verify">
          <div>
            <h3>${text.heading}</h3>
            <p>${text.text}</p>
          </div>
          <div class="verify__commands">
            ${code('Linux', 'sha256sum -c SHA256SUMS.txt --ignore-missing', copy.install.copy)}
            ${code('Windows, PowerShell', `Get-FileHash .\\${names.windows} -Algorithm SHA256`, copy.install.copy)}
            <p>${text.windows}</p>
          </div>
        </div>`,
  );
}

function faq({ faq: copy }) {
  const items = copy.items
    .map(([question, answer]) => `<article><h3>${question}</h3><p>${answer}</p></article>`)
    .join('');
  return section('faq', copy.title, copy.note, `<div class="faq">${items}</div>`);
}

function history(copy, releases) {
  if (releases.length === 0) return '';
  const rows = releases
    .map((release) => {
      const links = PLATFORMS.filter(({ id }) => release.files[id])
        .map(({ id }) => {
          const kind = copy.files.platforms[id][1];
          return `<a href="${escapeHtml(release.files[id].url)}" aria-label="${kind}, ${escapeHtml(release.tag)}">${kind}</a>`;
        })
        .join('');
      return `<li><strong>${escapeHtml(release.tag)}</strong><time datetime="${escapeHtml(release.publishedAt)}">${formatDate(release.publishedAt, copy)}</time><span>${links}</span></li>`;
    })
    .join('');
  return section(
    'history',
    copy.history.title,
    copy.history.note,
    `<ol class="history">${rows}</ol>`,
  );
}

function footer({ footer: copy, githubShort }) {
  return `<footer class="footer">
      <div class="footer__inner">
        <p>${copy.about} ${copy.digicode} ${copy.engraving}</p>
        <nav aria-label="${githubShort}">
          <a href="${REPO_URL}">${githubShort}</a>
          <a href="${LAB_URL}">${copy.lab}</a>
        </nav>
      </div>
    </footer>`;
}

export function renderPage({ lang, releases, asset }) {
  const copy = LOCALES[lang];
  const [latest, ...earlier] = releases;
  const base = copy.path === '' ? '' : '../';
  const file = (name) => `${base}${asset(name)}`;
  const nav = Object.entries(copy.nav)
    .map(([id, label]) => `<a href="#${id}">${label}</a>`)
    .join('');
  const other = copy.switchTo;
  return `<!doctype html>
<html lang="${lang}">
  <head>
    ${head(lang, copy, latest, file)}
  </head>
  <body data-copied="${copy.install.copied}">
    <a class="skip" href="#main">${copy.skip}</a>
    <header class="bar">
      <div class="bar__inner">
        <img class="bar__mark" src="${file('mark.svg')}" alt="Clio Reader" width="56" height="56" />
        <nav class="bar__nav" aria-label="${copy.navLabel}">${nav}</nav>
        <a class="bar__github" href="${REPO_URL}">${copy.github}</a>
        <a class="bar__lang" href="${base}${LOCALES[other.lang].path || './'}" hreflang="${other.lang}" lang="${other.lang}" aria-label="${other.label}, ${other.name}" data-lang="${other.lang}">${other.label}</a>
      </div>
    </header>
    ${hero(copy, latest, file)}
    <main class="sheet frame" id="main">
      ${[
        shelf(copy, file),
        read(lang, copy, file),
        files(copy, latest),
        notes(copy, latest),
        install(copy, latest),
        verify(copy, latest),
        faq(copy),
        history(copy, earlier.slice(0, 8)),
      ].join('\n      ')}
    </main>
    ${footer(copy)}
  </body>
</html>
`;
}

export function renderSitemap(latest) {
  const links = Object.keys(LOCALES)
    .map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${pageUrl(lang)}"/>`)
    .join('');
  const urls = Object.keys(LOCALES)
    .map(
      (lang) =>
        `<url><loc>${pageUrl(lang)}</loc><lastmod>${escapeHtml(latest.publishedAt)}</lastmod>${links}</url>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>
`;
}
