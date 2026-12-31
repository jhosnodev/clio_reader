/**
 * reader-entry.ts — Entry point del lector de libros (webview)
 *
 * Comunicación con el host: el host usa webview.executeJavaScript() para
 * llamar a window.__initFromHost(data) una vez que lee el archivo.
 */

window.addEventListener('error', (e) => {
  console.error('[reader-entry] UNCAUGHT ERROR:', e.message, e.filename, e.lineno, e.error);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[reader-entry] UNHANDLED REJECTION:', e.reason);
});

import type { ReaderDocument, TocNavEntry, TocTree } from '@clio-reader/reader-core';
import {
  OPEN_URL_SENTINEL,
  ReaderFactory,
  classifyReaderLink,
  findTextMatches,
  hasTextAnchor,
  isSearchableQuery,
  withTextAnchor,
} from '@clio-reader/reader-core';
import {
  DEFAULT_READER_MARGIN,
  type ReaderPreferences,
  type ReaderLocator,
  type TextAnchor,
} from '@clio-reader/domain';
import { highlightRegistryName, locatorsEqual } from '@clio-reader/annotations';
import { EpubReaderAdapter } from '@clio-reader/reader-epub';
import { PdfReaderAdapter } from '@clio-reader/reader-pdf';
import { CbzReaderAdapter } from '@clio-reader/reader-cbz';
import { MarkdownReaderAdapter } from '@clio-reader/reader-md';
import {
  PREFERENCES_SENTINEL,
  lineHeightToButton,
  marginToPx,
  pixelSizeFor,
  stepFontScale,
  themeFromWebview,
  webviewFontFor,
  webviewThemeFor,
} from './reader-prefs';
import { createProgressBar } from './reader-progress-controller';
import { createWheelPager, scrollCommandForKey, wheelDeltaPx } from './reader-scroll';
import type { ProgressBarController } from './reader-progress-controller';
import { createSelectionGate } from './reader-selection-gate';
import type { SelectionGate } from './reader-selection-gate';
import { scrollRatio, scrollTopForRatio } from './reader-progress-bar';
import {
  classifyMove,
  dragProgress,
  effectiveDelta,
  gestureVelocity,
  isInEdgeZone,
  resolveBackAction,
  shouldCommit,
  type DragMode,
} from './reader-gestures';
import {
  chapterBoundaryScrollTop,
  initialWindow,
  preloadAction,
  sectionIndexAt,
  sectionProgressRatio,
  trimPlan,
  type SectionBox,
  type WindowRange,
} from './reader-continuous';
import {
  applyStaticTranslations,
  coerceLocale,
  detectLocale,
  setLocale,
  t,
  tp,
} from '@clio-reader/i18n';
import {
  isSameDocumentPosition,
  parseLocator,
  progressPercent,
  withProgression,
  withPageScroll,
  withScrollRatio,
} from './components/reader-progress';
import type { WebviewTheme } from './reader-prefs';
import {
  clearHighlightRanges,
  clearNoteHighlights,
  captureSelection,
  getPlainText,
  indexChapterText,
  paintActiveNoteHighlight,
  paintHighlightRanges,
  paintNoteHighlights,
  paintSearchHighlight,
  resolveAnchorRange,
} from './reader-text-anchor';

/* ==========================================================================
   Constantes
   ========================================================================== */

const SUPPORTED_FORMATS = ['epub', 'pdf', 'cbz', 'md'] as const;
type SupportedFormat = (typeof SUPPORTED_FORMATS)[number];

const SCROLL_SETTLE_MS = 300;
const SELECTION_SETTLE_MS = 250;
const LOCATOR_REFRESH_MS = 250;
const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

let scrollSettleTimer: ReturnType<typeof setTimeout> | null = null;

const DEFAULT_PREFERENCES: ReaderPreferences = {
  theme: 'light',
  backgroundColor: '#ffffff',
  foregroundColor: '#1f2937',
  accentColor: '#2563eb',
  fontFamily: 'system',
  fontScale: 1,
  lineHeight: 1.5,
  margin: DEFAULT_READER_MARGIN,
  readingDirection: 'ltr',
};

/* ==========================================================================
   Sanitización de HTML
   ========================================================================== */

const BLOCKED_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'textarea',
  'button',
  'link',
];
const EVENT_HANDLER_REGEX = /\bon\w+\s*=/gi;
const DANGEROUS_ATTRS = ['srcdoc', 'data', 'codebase', 'formaction'];

function sanitizeHtml(html: string): string {
  let result = html;
  for (const tag of BLOCKED_TAGS) {
    result = result.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, 'gi'), '');
    result = result.replace(new RegExp(`<${tag}\\b[^>]*/>`, 'gi'), '');
  }
  for (const attr of DANGEROUS_ATTRS) {
    result = result.replace(new RegExp(`\\s${attr}\\s*=\\s*["'][^"']*["']`, 'gi'), '');
  }
  result = result.replace(EVENT_HANDLER_REGEX, '');
  return result;
}

/* ==========================================================================
   Resolución de imágenes embebidas en EPUB
   ========================================================================== */

const IMG_SRC_REGEX = /<img\b([^>]*?)src\s*=\s*["']([^"']+)["']([^>]*?)>/gi;
const SVG_IMAGE_HREF_RE = /<image\b([^>]*?)(?:xlink:)?href\s*=\s*["']([^"']+)["']([^>]*?)>/gi;
const FAILED_IMG_CLASS = 'epub-img-failed';

/** Caché acumulativa de blob URLs por documento: en lectura continua varias
 *  secciones conviven en el DOM y revocar la del render anterior rompería sus
 *  imágenes. Se vacía al cargar un documento nuevo. */
const blobUrlBySrc = new Map<string, string>();

function resetImageBlobUrls(): void {
  for (const url of blobUrlBySrc.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  blobUrlBySrc.clear();
}

function addFailedImgClass(match: string): string {
  if (match.includes('class=')) {
    return match.replace(/class\s*=\s*["']([^"']*)["']/, `class="$1 ${FAILED_IMG_CLASS}"`);
  }
  if (match.charAt(4) === ' ' || match.charAt(4) === '>') {
    return match.replace(/<img\b/, `<img class="${FAILED_IMG_CLASS}"`);
  }
  return match.replace(/<image\b/, `<image class="${FAILED_IMG_CLASS}"`);
}

async function resolveImagesInHtml(readerDoc: ReaderDocument, html: string): Promise<string> {
  const allSrcs: string[] = [];
  const srcTypes: Map<string, 'img' | 'svg'> = new Map();
  let m: RegExpExecArray | null;

  const srcRegex = new RegExp(IMG_SRC_REGEX.source, 'gi');
  while ((m = srcRegex.exec(html)) !== null) {
    if (m[2]) {
      const src = stripFragment(m[2]);
      allSrcs.push(src);
      srcTypes.set(src, 'img');
    }
  }
  const svgRegex = new RegExp(SVG_IMAGE_HREF_RE.source, 'gi');
  while ((m = svgRegex.exec(html)) !== null) {
    if (m[2]) {
      const src = stripFragment(m[2]);
      allSrcs.push(src);
      srcTypes.set(src, 'svg');
    }
  }

  if (allSrcs.length === 0) return html;
  if (!readerDoc.getImageData) return html;

  const blobUrlCache = new Map<string, string>();

  const srcsToResolve = [
    ...new Set(allSrcs.filter((s) => !s.startsWith('data:') && !s.startsWith('blob:'))),
  ];
  for (const src of srcsToResolve) {
    const cached = blobUrlBySrc.get(src);
    if (cached) {
      blobUrlCache.set(src, cached);
      continue;
    }
    try {
      const result = await readerDoc.getImageData(src);
      if (result) {
        const buf = result.data.buffer as ArrayBuffer;
        const blob = new Blob(
          [buf.slice(result.data.byteOffset, result.data.byteOffset + result.data.byteLength)],
          { type: result.mimeType },
        );
        const blobUrl = URL.createObjectURL(blob);
        blobUrlBySrc.set(src, blobUrl);
        blobUrlCache.set(src, blobUrl);
      } else {
        blobUrlCache.set(src, '');
      }
    } catch {
      blobUrlCache.set(src, '');
    }
  }

  let resultHtml = html;
  for (const [src, blobUrl] of blobUrlCache) {
    const safeSrc = escapeRegExp(src);
    if (!blobUrl) {
      resultHtml = resultHtml.replace(
        new RegExp(`(<img\\b[^>]*?src\\s*=\\s*["']${safeSrc}["'][^>]*?>)`, 'gi'),
        addFailedImgClass,
      );
      resultHtml = resultHtml.replace(
        new RegExp(`(<image\\b[^>]*?(?:xlink:)?href\\s*=\\s*["']${safeSrc}["'][^>]*?>)`, 'gi'),
        addFailedImgClass,
      );
      continue;
    }
    resultHtml = resultHtml.replace(
      new RegExp(`(<img\\b[^>]*?)src\\s*=\\s*["']${safeSrc}["']([^>]*?>)`, 'gi'),
      `$1src="${blobUrl}"$2`,
    );
    resultHtml = resultHtml.replace(
      new RegExp(`(<image\\b[^>]*?)(xlink:)?href\\s*=\\s*["']${safeSrc}["']([^>]*?>)`, 'gi'),
      (_match, pre, xlinkPrefix, post) => {
        return `${pre}${xlinkPrefix ? 'xlink:' : ''}href="${blobUrl}"${post}`;
      },
    );
  }
  return resultHtml;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function stripFragment(href: string): string {
  const i = href.indexOf('#');
  return i >= 0 ? href.substring(0, i) : href;
}

/* ==========================================================================
   Query params
   ========================================================================== */

interface QueryParams {
  readonly uri: string;
  readonly format: SupportedFormat;
}

interface HostParams {
  readonly uri?: string;
  readonly format?: string;
}

function readHostParams(): HostParams {
  const hostParams = (window as unknown as { __clioHostParams?: HostParams }).__clioHostParams;
  return hostParams ?? {};
}

function parseQueryParams(): QueryParams {
  const params = new URLSearchParams(window.location.search);
  const hostParams = readHostParams();
  const uri = params.get('uri') ?? hostParams.uri;
  const format = (params.get('format') ?? hostParams.format)?.toLowerCase();
  if (!uri) throw new ReaderError(t('reader.error.missingUri'));
  if (!format || !isSupportedFormat(format))
    throw new ReaderError(`Formato no soportado: "${format ?? 'desconocido'}"`);
  return { uri, format };
}

function isSupportedFormat(value: string): value is SupportedFormat {
  return (SUPPORTED_FORMATS as readonly string[]).includes(value);
}

function openErrorMessage(error: unknown): string {
  return error instanceof ReaderError ? error.message : t('reader.error.unreadable');
}

class ReaderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReaderError';
  }
}

/* ==========================================================================
   UI State
   ========================================================================== */

type UIState =
  | { readonly type: 'loading' }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'content' };

function setUIState(state: UIState): void {
  const reader = document.getElementById('reader');
  const loading = document.getElementById('reader-loading');
  const error = document.getElementById('reader-error');
  const page = document.getElementById('page');
  const bar = document.getElementById('r-bar');
  const foot = document.getElementById('r-foot');

  // Show/hide the reader container (adds .open to slide it in)
  if (reader) {
    if (state.type === 'content' || state.type === 'error') {
      reader.classList.add('open');
      reader.removeAttribute('aria-hidden');
    } else {
      reader.classList.remove('open');
      reader.setAttribute('aria-hidden', 'true');
    }
  }

  if (loading) loading.style.display = state.type === 'loading' ? 'flex' : 'none';
  if (error) error.style.display = state.type === 'error' ? 'flex' : 'none';
  if (page) page.style.display = state.type === 'content' ? '' : 'none';
  if (bar) bar.style.display = state.type === 'content' ? 'flex' : 'none';
  if (foot) foot.style.display = state.type === 'content' ? 'flex' : 'none';

  if (state.type === 'error') {
    const msg = document.getElementById('reader-error-message');
    if (msg) msg.textContent = state.message;
  }
}

/* ==========================================================================
   Lectura continua (EPUB/MD): ventana de capítulos en un solo scroll
   ========================================================================== */

interface ContinuousSectionRoot {
  readonly index: number;
  readonly el: HTMLElement;
}

interface ContinuousState {
  readonly doc: ReaderDocument;
  readonly count: number;
  window: WindowRange;
  sections: SectionBox[];
  current: number;
  busy: boolean;
  dirty: boolean;
  raf: number | null;
}

let continuous: ContinuousState | null = null;
let reanchorTimer: ReturnType<typeof setTimeout> | null = null;

function isContinuousDoc(doc: ReaderDocument): boolean {
  return (
    doc.capabilities.reflowable &&
    typeof doc.getChapterContentAt === 'function' &&
    typeof doc.getChapterCount === 'function'
  );
}

function windowFromSections(sections: readonly SectionBox[]): WindowRange {
  if (sections.length === 0) return { first: 0, last: -1 };
  return { first: sections[0]!.index, last: sections[sections.length - 1]!.index };
}

function continuousSectionElements(): HTMLElement[] {
  const page = document.getElementById('page');
  if (!page) return [];
  const els = [...page.querySelectorAll<HTMLElement>('section.r-chapter')];
  els.sort((a, b) => Number(a.dataset.chapterIdx) - Number(b.dataset.chapterIdx));
  return els;
}

function currentSectionElement(): HTMLElement | null {
  if (!continuous) return null;
  const current = continuous.current;
  return (
    continuousSectionElements().find((el) => Number(el.dataset.chapterIdx) === current) ?? null
  );
}

/** Cajas de las secciones cargadas, en coordenadas del contenido de scroll. */
function measureContinuousSections(): SectionBox[] {
  const scroll = document.getElementById('r-scroll');
  const page = document.getElementById('page');
  if (!scroll || !page) return [];
  const els = continuousSectionElements();
  if (els.length === 0) return [];
  const scrollRect = scroll.getBoundingClientRect();
  const scrollTop = scroll.scrollTop;
  const toContentY = (rectTop: number): number => rectTop - scrollRect.top + scrollTop;
  const boxes: SectionBox[] = [];
  for (let i = 0; i < els.length; i++) {
    const top = toContentY(els[i]!.getBoundingClientRect().top);
    const end =
      i + 1 < els.length
        ? toContentY(els[i + 1]!.getBoundingClientRect().top)
        : toContentY(page.getBoundingClientRect().bottom);
    boxes.push({ index: Number(els[i]!.dataset.chapterIdx), top, end });
  }
  return boxes;
}

function contentTopInScroll(el: HTMLElement, scroll: HTMLElement): number {
  return el.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
}

/** Aplica `mutate` manteniendo fija la posición en pantalla del ancla. */
function withScrollAnchor(
  scroll: HTMLElement,
  anchor: HTMLElement | null,
  mutate: () => void,
): void {
  if (!anchor) {
    mutate();
    return;
  }
  const before = contentTopInScroll(anchor, scroll);
  mutate();
  const after = contentTopInScroll(anchor, scroll);
  if (after !== before) scroll.scrollTop += after - before;
}

/** Tras insertar contenido por encima, las imágenes que aún cargan siguen
 *  desplazando el ancla: se re-aplica la corrección al asentar el layout. */
function scheduleScrollReanchor(scroll: HTMLElement, anchor: HTMLElement): void {
  const before = contentTopInScroll(anchor, scroll);
  const scrollTopAtSchedule = scroll.scrollTop;
  if (reanchorTimer !== null) clearTimeout(reanchorTimer);
  reanchorTimer = setTimeout(() => {
    reanchorTimer = null;
    if (!anchor.isConnected || scroll.scrollTop !== scrollTopAtSchedule) return;
    const after = contentTopInScroll(anchor, scroll);
    if (after !== before) scroll.scrollTop += after - before;
  }, SCROLL_SETTLE_MS);
}

function sectionScrollRange(box: SectionBox): { start: number; end: number } {
  return { start: box.index === 0 ? 0 : box.top, end: box.end };
}

function applyContinuousScrollPosition(
  scroll: HTMLElement,
  sections: readonly SectionBox[],
  target: number,
  restoreRatio?: number,
): void {
  const box = sections.find((s) => s.index === target);
  if (!box) {
    scroll.scrollTop = 0;
    return;
  }
  const { start, end } = sectionScrollRange(box);
  if (typeof restoreRatio === 'number') {
    const scrollable = Math.max(0, end - start - scroll.clientHeight);
    const ratio = Math.min(1, Math.max(0, restoreRatio));
    scroll.scrollTop = start + ratio * scrollable;
  } else {
    scroll.scrollTop = start;
  }
}

async function buildContinuousSection(
  doc: ReaderDocument,
  idx: number,
): Promise<HTMLElement | null> {
  if (!doc.getChapterContentAt) return null;
  const raw = await doc.getChapterContentAt(idx);
  const resolved = await resolveImagesInHtml(doc, raw);
  const section = document.createElement('section');
  section.className = 'r-chapter';
  section.dataset.chapterIdx = String(idx);
  section.innerHTML = sanitizeHtml(resolved);
  return section;
}

async function buildContinuousWindow(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  target: number,
  restoreRatio?: number,
): Promise<void> {
  const contentEl = document.getElementById('page');
  const scroll = document.getElementById('r-scroll');
  if (!contentEl || !scroll) return;

  continuous = null;
  cancelScrollSettle();

  const count = (await readerDoc.getChapterCount?.()) ?? 0;
  const range = initialWindow(target, count);

  contentEl.innerHTML = '';
  for (let idx = range.first; idx <= range.last; idx++) {
    const section = await buildContinuousSection(readerDoc, idx);
    if (section) contentEl.append(section);
  }
  await installThemeStyle(readerDoc, preferences, contentEl);

  const sections = measureContinuousSections();
  continuous = {
    doc: readerDoc,
    count,
    window: windowFromSections(sections),
    sections,
    current: target,
    busy: false,
    dirty: false,
    raf: null,
  };

  applyContinuousScrollPosition(scroll, sections, target, restoreRatio);
  refreshProgressFromScroll();
  if (typeof restoreRatio === 'number') scheduleContinuousSettle(target, restoreRatio);
  await updateChapterInfo(readerDoc);
}

async function renderContinuous(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  restoreRatio?: number,
): Promise<void> {
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return;
  const target = readerDoc.getCurrentChapterIndex ? await readerDoc.getCurrentChapterIndex() : 0;

  if (continuous && continuous.doc === readerDoc) {
    const sections = measureContinuousSections();
    continuous.sections = sections;
    if (sections.some((s) => s.index === target)) {
      cancelScrollSettle();
      applyContinuousScrollPosition(scroll, sections, target, restoreRatio);
      refreshProgressFromScroll();
      if (typeof restoreRatio === 'number') scheduleContinuousSettle(target, restoreRatio);
      await updateChapterInfo(readerDoc);
      continuous.current = target;
      return;
    }
    continuous = null;
  }

  await buildContinuousWindow(readerDoc, preferences, target, restoreRatio);
}

/** Sincroniza el capítulo actual del adaptador con la sección visible. */
async function syncAdapterToSection(idx: number): Promise<void> {
  const state = continuous;
  if (!state || state.current === idx || !state.doc.goToChapter) return;
  try {
    await state.doc.goToChapter(idx);
    state.current = idx;
    await updateChapterInfo(state.doc);
    scheduleLocatorRefresh();
  } catch (error) {
    console.warn('[reader-entry] no se pudo sincronizar el capítulo:', error);
  }
}

function scheduleContinuousTick(): void {
  const state = continuous;
  if (!state) return;
  if (state.busy) {
    state.dirty = true;
    return;
  }
  if (state.raf !== null) return;
  state.raf = requestAnimationFrame(() => {
    state.raf = null;
    void continuousTick();
  });
}

async function continuousTick(): Promise<void> {
  const state = continuous;
  if (!state || state.busy) return;
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return;

  state.busy = true;
  try {
    const sections = measureContinuousSections();
    state.sections = sections;
    if (sections.length === 0) return;
    const readingY = scroll.scrollTop;
    const nextCurrent = sectionIndexAt(sections, readingY);
    if (nextCurrent >= 0 && nextCurrent !== state.current) {
      await syncAdapterToSection(nextCurrent);
      if (continuous === state && state.current === nextCurrent) {
        await updateTocCurrent(state.doc);
        refreshNoteHighlights();
        refreshHighlightHighlights();
      }
    }

    const action = preloadAction({
      readingY,
      viewportHeight: scroll.clientHeight,
      sections,
      window: state.window,
      count: state.count,
    });
    if (action === 'append') await continuousAppend(state);
    else if (action === 'prepend') await continuousPrepend(state, scroll);

    if (continuous === state) await continuousTrim(state, scroll);
  } catch (error) {
    console.warn('[reader-entry] continuous tick falló:', error);
  } finally {
    state.busy = false;
    if (state.dirty) {
      state.dirty = false;
      scheduleContinuousTick();
    }
  }
}

async function continuousAppend(state: ContinuousState): Promise<void> {
  const target = state.window.last + 1;
  if (target >= state.count) return;
  const section = await buildContinuousSection(state.doc, target);
  const page = document.getElementById('page');
  if (!section || !page || continuous !== state) return;
  page.insertBefore(section, themeStyleElement(page));
  state.sections = measureContinuousSections();
  state.window = windowFromSections(state.sections);
}

async function continuousPrepend(state: ContinuousState, scroll: HTMLElement): Promise<void> {
  const target = state.window.first - 1;
  if (target < 0) return;
  const section = await buildContinuousSection(state.doc, target);
  const page = document.getElementById('page');
  if (!section || !page || continuous !== state) return;
  const firstEl = page.querySelector<HTMLElement>('section.r-chapter');
  const anchor = currentSectionElement() ?? firstEl;
  withScrollAnchor(scroll, anchor, () => {
    if (firstEl) page.insertBefore(section, firstEl);
    else page.insertBefore(section, themeStyleElement(page));
  });
  state.sections = measureContinuousSections();
  state.window = windowFromSections(state.sections);
  if (anchor) scheduleScrollReanchor(scroll, anchor);
}

async function continuousTrim(state: ContinuousState, scroll: HTMLElement): Promise<void> {
  const sections = measureContinuousSections();
  state.sections = sections;
  if (sections.length === 0) return;
  const readingY = scroll.scrollTop;
  const drops = trimPlan({
    window: state.window,
    current: state.current,
    sections,
    viewportTop: readingY,
    viewportBottom: readingY + scroll.clientHeight,
  });
  if (drops.length === 0) return;
  const page = document.getElementById('page');
  if (!page) return;
  const anchor = currentSectionElement();
  withScrollAnchor(scroll, anchor, () => {
    for (const idx of drops) {
      page.querySelector(`section[data-chapter-idx="${idx}"]`)?.remove();
    }
  });
  state.sections = measureContinuousSections();
  state.window = windowFromSections(state.sections);
}

function anchorRoots(): readonly ContinuousSectionRoot[] {
  const page = document.getElementById('page');
  if (!page) return [];
  if (!continuous) return [{ index: -1, el: page }];
  return continuousSectionElements().map((el) => ({
    index: Number(el.dataset.chapterIdx),
    el,
  }));
}

function anchorRootForLocator(locator: ReaderLocator): HTMLElement | null {
  const page = document.getElementById('page');
  if (!page) return null;
  if (!continuous) return page;
  const order = 'positionOrder' in locator ? locator.positionOrder : undefined;
  if (typeof order === 'number') {
    return page.querySelector<HTMLElement>(`section[data-chapter-idx="${order}"]`);
  }
  return currentSectionElement();
}

function selectionAnchorRoot(): HTMLElement | null {
  const page = document.getElementById('page');
  if (!page) return null;
  if (!continuous) return page;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return page;
  const start = selection.getRangeAt(0).startContainer;
  const el = start instanceof Element ? start : start.parentElement;
  const section = el?.closest('section.r-chapter');
  return section instanceof HTMLElement ? section : page;
}

/* ==========================================================================
   Renderizado de capítulo
   ========================================================================== */

async function renderChapter(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  restoreRatio?: number,
): Promise<void> {
  const contentEl = document.getElementById('page');
  if (!contentEl) return;
  clearNoteHighlights();
  clearHighlightRanges();

  if (!readerDoc.getCurrentChapterContent) {
    continuous = null;
    await renderFixedLayoutPage(readerDoc, contentEl, restoreRatio);
    return;
  }

  if (isContinuousDoc(readerDoc)) {
    await renderContinuous(readerDoc, preferences, restoreRatio);
    return;
  }

  continuous = null;

  const htmlContent = await readerDoc.getCurrentChapterContent();
  const resolvedHtml = await resolveImagesInHtml(readerDoc, htmlContent);
  contentEl.innerHTML = sanitizeHtml(resolvedHtml);

  await installThemeStyle(readerDoc, preferences, contentEl);

  await updateChapterInfo(readerDoc);

  const scroll = document.getElementById('r-scroll');
  if (scroll) {
    cancelScrollSettle();
    applyScrollRatio(scroll, restoreRatio);
    refreshProgressFromScroll();
    if (typeof restoreRatio === 'number') scheduleScrollSettle(scroll, restoreRatio);
  }
}

let fixedPageBlobUrls: string[] = [];

function revokeFixedPageBlobUrls(): void {
  for (const url of fixedPageBlobUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  fixedPageBlobUrls = [];
}

/** Renderiza formatos de página fija (PDF en canvas, CBZ como imagen). */
async function renderFixedLayoutPage(
  readerDoc: ReaderDocument,
  contentEl: HTMLElement,
  pageScrollRatio?: number,
): Promise<void> {
  const doc = readerDoc as unknown as Record<string, unknown>;
  const renderPage = doc.renderPage as
    ((canvas: HTMLCanvasElement) => Promise<unknown>) | undefined;
  const getCurrentImage = doc.getCurrentImage as (() => Promise<Uint8Array>) | undefined;
  const getImageMimeType = doc.getImageMimeType as (() => Promise<string>) | undefined;

  const scroll = document.getElementById('r-scroll');
  if (scroll) {
    cancelScrollSettle();
    scroll.scrollTop = 0;
  }

  if (typeof renderPage === 'function') {
    revokeFixedPageBlobUrls();
    contentEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'reader-fixed-canvas';
    contentEl.append(canvas);
    await renderPage.call(doc, canvas);
  } else if (typeof getCurrentImage === 'function' && typeof getImageMimeType === 'function') {
    revokeFixedPageBlobUrls();
    contentEl.innerHTML = '';
    const [bytes, mimeType] = await Promise.all([
      getCurrentImage.call(doc),
      getImageMimeType.call(doc),
    ]);
    const blob = new Blob([bytes.slice()], { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);
    fixedPageBlobUrls.push(blobUrl);
    const img = document.createElement('img');
    img.className = 'reader-fixed-image';
    img.alt = t('reader.pageAlt');
    img.src = blobUrl;
    contentEl.append(img);
    await img.decode().catch(() => undefined);
  } else {
    throw new ReaderError(t('reader.error.noRender'));
  }

  if (scroll && typeof pageScrollRatio === 'number') applyScrollRatio(scroll, pageScrollRatio);
  wheelPager.reset();
  await updateChapterInfo(readerDoc);
}

function applyScrollRatio(scroll: HTMLElement, ratio?: number): void {
  scroll.scrollTop =
    typeof ratio === 'number'
      ? scrollTopForRatio(ratio, scroll.scrollHeight, scroll.clientHeight)
      : 0;
}

/** Las imágenes del EPUB se decodifican tras el render y desplazan el texto: reaplicamos la
 *  posición restaurada cuando el layout asienta, salvo que el usuario ya se haya movido. */
function scheduleScrollSettleWith(scroll: HTMLElement, apply: () => void): void {
  let interacted = false;
  const stopListening = (): void => {
    scroll.removeEventListener('wheel', markInteraction);
    scroll.removeEventListener('touchstart', markInteraction);
    window.removeEventListener('keydown', markKeyboardInteraction);
  };
  const markInteraction = (): void => {
    interacted = true;
    stopListening();
  };
  // El teclado no pasa por #r-scroll (no es focusable), así que se escucha en window.
  const markKeyboardInteraction = (event: KeyboardEvent): void => {
    if (SCROLL_KEYS.has(event.key)) markInteraction();
  };

  scroll.addEventListener('wheel', markInteraction, { passive: true });
  scroll.addEventListener('touchstart', markInteraction, { passive: true });
  window.addEventListener('keydown', markKeyboardInteraction);

  scrollSettleTimer = setTimeout(() => {
    scrollSettleTimer = null;
    stopListening();
    if (interacted) return;
    apply();
  }, SCROLL_SETTLE_MS);
}

function scheduleScrollSettle(scroll: HTMLElement, ratio: number): void {
  scheduleScrollSettleWith(scroll, () => {
    applyScrollRatio(scroll, ratio);
    refreshProgressFromScroll();
  });
}

/** Posición restaurada en lectura continua: reaplica la posición dentro de la
 *  sección objetivo cuando el layout de imágenes asienta. */
function scheduleContinuousSettle(target: number, ratio: number): void {
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return;
  scheduleScrollSettleWith(scroll, () => {
    if (!continuous) return;
    const sections = measureContinuousSections();
    continuous.sections = sections;
    applyContinuousScrollPosition(scroll, sections, target, ratio);
    refreshProgressFromScroll();
  });
}

function cancelScrollSettle(): void {
  if (scrollSettleTimer !== null) {
    clearTimeout(scrollSettleTimer);
    scrollSettleTimer = null;
  }
  if (reanchorTimer !== null) {
    clearTimeout(reanchorTimer);
    reanchorTimer = null;
  }
}

interface ReadingAnchor {
  readonly node: Text;
  readonly offset: number;
  readonly top: number;
}

const READING_ANCHOR_PROBE_PX = 240;
const READING_ANCHOR_STEP_PX = 12;

let lastReadingAnchor: ReadingAnchor | null = null;
let readingAnchorFrame = 0;
let readingPositionQueue: Promise<void> = Promise.resolve();

function textOffsetTop(node: Text, offset: number): number | null {
  if (node.length === 0) return null;
  const start = Math.min(Math.max(offset, 0), node.length - 1);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + 1);
  const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
  return rect.height > 0 || rect.width > 0 ? rect.top : null;
}

function captureReadingAnchor(scroll: HTMLElement): ReadingAnchor | null {
  const page = document.getElementById('page');
  if (!page || !currentReaderDoc?.capabilities.reflowable) return null;
  const scrollRect = scroll.getBoundingClientRect();
  const pageRect = page.getBoundingClientRect();
  const x = Math.min(
    Math.max(scrollRect.left + scrollRect.width / 2, pageRect.left + 1),
    pageRect.right - 1,
  );
  const limit = Math.min(scrollRect.height, READING_ANCHOR_PROBE_PX);
  for (let dy = 4; dy < limit; dy += READING_ANCHOR_STEP_PX) {
    const position = document.caretRangeFromPoint(x, scrollRect.top + dy);
    const node = position?.startContainer;
    if (!(node instanceof Text) || !page.contains(node) || !node.textContent?.trim()) continue;
    const top = textOffsetTop(node, position!.startOffset);
    if (top === null) continue;
    return { node, offset: position!.startOffset, top: top - scrollRect.top };
  }
  return null;
}

function restoreReadingAnchor(scroll: HTMLElement, anchor: ReadingAnchor): void {
  if (!anchor.node.isConnected) return;
  const top = textOffsetTop(anchor.node, anchor.offset);
  if (top === null) return;
  const delta = top - scroll.getBoundingClientRect().top - anchor.top;
  if (Math.abs(delta) >= 1) scroll.scrollTop += delta;
}

function rememberReadingAnchor(): void {
  if (readingAnchorFrame) return;
  readingAnchorFrame = requestAnimationFrame(() => {
    readingAnchorFrame = 0;
    const scroll = document.getElementById('r-scroll');
    lastReadingAnchor = scroll ? captureReadingAnchor(scroll) : null;
  });
}

/** Aplica un cambio de layout (tipografía, márgenes) sin mover el texto que se
 *  estaba leyendo: la línea del borde superior sigue en el mismo sitio. */
function keepReadingPosition(change: () => void | Promise<void>): Promise<void> {
  readingPositionQueue = readingPositionQueue.then(async () => {
    const scroll = document.getElementById('r-scroll');
    const anchor = scroll ? captureReadingAnchor(scroll) : null;
    cancelScrollSettle();
    try {
      await change();
    } finally {
      if (scroll && anchor) {
        restoreReadingAnchor(scroll, anchor);
        lastReadingAnchor = anchor;
        refreshProgressFromScroll();
        scheduleContinuousTick();
        scheduleLocatorRefresh();
      }
    }
  });
  return readingPositionQueue;
}

function restoreAfterViewportResize(): void {
  const scroll = document.getElementById('r-scroll');
  if (!scroll || !lastReadingAnchor) return;
  restoreReadingAnchor(scroll, lastReadingAnchor);
  scheduleContinuousTick();
}

async function updateChapterInfo(readerDoc: ReaderDocument): Promise<void> {
  const btnPrev = document.getElementById('prev-page') as HTMLButtonElement | null;
  const btnNext = document.getElementById('next-page') as HTMLButtonElement | null;

  if (readerDoc.getCurrentPageIndex && readerDoc.getTotalPages) {
    const currentIndex = await readerDoc.getCurrentPageIndex!();
    const totalPages = await readerDoc.getTotalPages!();
    paintProgressBar(currentIndex, totalPages);
    if (btnPrev) btnPrev.disabled = currentIndex <= 0;
    if (btnNext) btnNext.disabled = currentIndex >= totalPages - 1;
    return;
  }

  const canNavigateByChapter = Boolean(
    readerDoc.getCurrentChapterIndex && readerDoc.getChapterCount,
  );
  if (!canNavigateByChapter) {
    paintProgressBar(0, 0);
    if (btnPrev) btnPrev.disabled = true;
    if (btnNext) btnNext.disabled = true;
    return;
  }

  const currentIndex = await readerDoc.getCurrentChapterIndex!();
  const totalChapters = await readerDoc.getChapterCount!();
  paintProgressBar(currentIndex, totalChapters);
  if (btnPrev) btnPrev.disabled = currentIndex <= 0;
  if (btnNext) btnNext.disabled = currentIndex >= totalChapters - 1;
}

async function refreshReaderStyle(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
): Promise<void> {
  const contentEl = document.getElementById('page');
  if (!contentEl) return;
  await installThemeStyle(readerDoc, preferences, contentEl);
}

const THEME_STYLE_ATTR = 'data-clio-theme';

function themeStyleElement(contentEl: HTMLElement): HTMLStyleElement | null {
  return contentEl.querySelector<HTMLStyleElement>(`:scope > style[${THEME_STYLE_ATTR}]`);
}

async function installThemeStyle(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  contentEl: HTMLElement,
): Promise<void> {
  if (!readerDoc.applyPreferences) return;
  const css = await readerDoc.applyPreferences(preferences);
  contentEl.querySelectorAll(`:scope > style[${THEME_STYLE_ATTR}]`).forEach((el) => el.remove());
  const styleEl = document.createElement('style');
  styleEl.setAttribute(THEME_STYLE_ATTR, '');
  styleEl.textContent = css;
  contentEl.append(styleEl);
}

/* ==========================================================================
   Barra de progreso
   ========================================================================== */

let progressBar: ProgressBarController | null = null;

function readScrollRatio(): number {
  if (!currentReaderDoc) return 0;
  if (!currentReaderDoc.capabilities.reflowable) return 1;
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return 0;
  if (continuous) {
    const sections = measureContinuousSections();
    continuous.sections = sections;
    const readingY = scroll.scrollTop;
    const box = sections.find((s) => s.index === sectionIndexAt(sections, readingY));
    if (box) return sectionProgressRatio(box, readingY, scroll.clientHeight);
  }
  return scrollRatio(scroll.scrollTop, scroll.scrollHeight, scroll.clientHeight);
}

function paintProgressBar(currentIndex: number, totalCount: number): void {
  progressBar?.setPosition(currentIndex, totalCount);
  progressBar?.paint();
}

function refreshProgressFromScroll(): void {
  progressBar?.notify();
}

function setupProgressBar(readerDoc: ReaderDocument, preferences: ReaderPreferences): void {
  const track = document.getElementById('track');
  const fill = document.getElementById('track-fill');
  const label = document.getElementById('pct');
  if (!track || !fill || !label) return;

  const fixedLayout = !readerDoc.capabilities.reflowable;
  progressBar = createProgressBar({
    elements: { track, fill, label },
    getScrollRatio: readScrollRatio,
    formatLabel: (positionIndex: number, positionCount: number, percent: number): string => {
      const rounded = Math.round(percent);
      if (positionCount <= 0) return t('reader.progress.percentOnly', { percent: rounded });
      const current = positionIndex + 1;
      return fixedLayout
        ? t('reader.progress.pages', { current, total: positionCount, percent: rounded })
        : t('reader.progress.chapter', { current, total: positionCount, percent: rounded });
    },
    onSeek: (idx) => {
      if (readerDoc.goToChapter) {
        void seekChapter(readerDoc, preferences, idx);
        return;
      }
      const goToPage = (readerDoc as unknown as Record<string, unknown>).goToPage as
        ((i: number) => Promise<ReaderLocator>) | undefined;
      if (goToPage) {
        void seekPage(readerDoc, preferences, idx);
      }
    },
  });

  const scroll = document.getElementById('r-scroll');
  if (!scroll) return;
  scroll.addEventListener(
    'scroll',
    () => {
      progressBar?.notify();
      scheduleLocatorRefresh();
      scheduleContinuousTick();
      rememberReadingAnchor();
      hideSelectionWidget();
    },
    { passive: true },
  );

  if (typeof ResizeObserver !== 'undefined') {
    let viewportWidth = scroll.clientWidth;
    let viewportHeight = scroll.clientHeight;
    const observer = new ResizeObserver(() => {
      if (scroll.clientWidth !== viewportWidth || scroll.clientHeight !== viewportHeight) {
        viewportWidth = scroll.clientWidth;
        viewportHeight = scroll.clientHeight;
        restoreAfterViewportResize();
      }
      progressBar?.notify();
    });
    observer.observe(scroll);
    const content = document.getElementById('page');
    if (content) observer.observe(content);
  }
}

/** Errores de navegación entre capítulos que el usuario ve como "límite". */
function isRecoverableNavigationError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'EpubNavigationError' || error.name === 'MarkdownNavigationError')
  );
}

async function seekChapter(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  idx: number,
): Promise<void> {
  try {
    await readerDoc.goToChapter?.(idx);
    await renderChapter(readerDoc, preferences);
    await syncLocator();
    await updateTocCurrent(readerDoc);
  } catch (error) {
    if (isRecoverableNavigationError(error)) return;
    throw error;
  }
}

async function seekPage(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  pageIndex: number,
  pageScrollRatio?: number,
): Promise<void> {
  const goToPage = (readerDoc as unknown as Record<string, unknown>).goToPage as
    ((i: number) => Promise<ReaderLocator>) | undefined;
  if (!goToPage) return;
  await goToPage.call(readerDoc, pageIndex);
  await renderChapter(readerDoc, preferences, pageScrollRatio);
  await syncLocator();
}

/* ==========================================================================
   Navegación
   ========================================================================== */

function setupNavigation(readerDoc: ReaderDocument, preferences: ReaderPreferences): void {
  const btnPrev = document.getElementById('prev-page');
  const btnNext = document.getElementById('next-page');
  if (btnPrev)
    btnPrev.addEventListener('click', () => navigateChapter(readerDoc, preferences, 'previous'));
  if (btnNext)
    btnNext.addEventListener('click', () => navigateChapter(readerDoc, preferences, 'next'));
}

async function syncLocator(): Promise<void> {
  if (!currentReaderDoc) return;
  const locator = await currentReaderDoc.getLocator();
  currentLocator = JSON.stringify(composeCurrentLocator(locator));
  renderNotesList(currentNotes);
  refreshNoteHighlights();
  refreshHighlightHighlights();
  refreshBookmarkButton();
}

/** Añade la posición vertical al locator cuando el formato es reflowable. */
function composeCurrentLocator(locator: ReaderLocator): ReaderLocator {
  const ratio = readScrollRatio();
  const scroll = document.getElementById('r-scroll');
  const positioned = currentReaderDoc?.capabilities.reflowable
    ? withScrollRatio(locator, ratio)
    : scroll
      ? withPageScroll(locator, scroll.scrollTop)
      : locator;
  const position = progressBar?.position();
  if (!position || position.chapterCount <= 0) return positioned;
  return withProgression(
    positioned,
    progressPercent(position.chapterIndex, position.chapterCount, ratio) / 100,
  );
}

let locatorRefreshTimer: ReturnType<typeof setTimeout> | null = null;

/** Mantiene el locator al día mientras el usuario scrollea, para que el progreso
 *  guardado por el host incluya la posición exacta y no solo el capítulo. */
function scheduleLocatorRefresh(): void {
  if (locatorRefreshTimer !== null) return;
  locatorRefreshTimer = setTimeout(() => {
    locatorRefreshTimer = null;
    void refreshLocatorPosition();
  }, LOCATOR_REFRESH_MS);
}

async function refreshLocatorPosition(): Promise<void> {
  if (!currentReaderDoc) return;
  currentLocator = JSON.stringify(composeCurrentLocator(await currentReaderDoc.getLocator()));
  refreshBookmarkButton();
}

async function navigateChapter(
  readerDoc: ReaderDocument,
  preferences: ReaderPreferences,
  direction: 'next' | 'previous',
  pageScrollRatio?: number,
): Promise<void> {
  try {
    if (direction === 'next') await readerDoc.goNext();
    else await readerDoc.goPrevious();
    await renderChapter(
      readerDoc,
      preferences,
      readerDoc.capabilities.reflowable ? undefined : pageScrollRatio,
    );
    await syncLocator();
    await updateTocCurrent(readerDoc);
  } catch (error) {
    if (isRecoverableNavigationError(error)) return;
    if (error instanceof Error && error.name === 'PdfPageOutOfBoundsError') return;
    if (error instanceof Error && error.name === 'CbzPageOutOfBoundsError') return;
    throw error;
  }
}

/* ==========================================================================
   Navegación por teclado
   ========================================================================== */

const KEY_SCROLL_RATIO = 0.9;
let keyboardNavBusy = false;

function setupKeyboardNavigation(): void {
  window.removeEventListener('keydown', handleKeyboardNavigation);
  window.addEventListener('keydown', handleKeyboardNavigation);
}

function handleKeyboardNavigation(event: KeyboardEvent): void {
  if (event.defaultPrevented) return;

  const readerDoc = currentReaderDoc;
  if (!readerDoc || keyboardNavBusy) return;

  const target = event.target;
  if (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, [contenteditable="true"]')
  ) {
    return;
  }
  const onControl =
    target instanceof HTMLElement &&
    Boolean(target.closest('button, a[href], [role="button"], summary'));

  const command = scrollCommandForKey(event.key, event, onControl);
  if (!command) return;

  event.preventDefault();

  switch (command.kind) {
    case 'step': {
      const forward = command.direction === 'forward';
      if (scrollWithinChapter(forward ? 1 : -1) || readerDoc.capabilities.reflowable) return;
      void runKeyboardNavigation(readerDoc, forward ? 'next' : 'previous', forward ? 0 : 1);
      return;
    }
    case 'turn': {
      const rtl = currentPreferences.readingDirection === 'rtl';
      const forward = command.direction === 'forward' ? !rtl : rtl;
      void runKeyboardNavigation(readerDoc, forward ? 'next' : 'previous');
      return;
    }
    case 'boundary':
      void runExclusiveNavigation(() => jumpToBoundary(readerDoc, command.edge, command.scope));
      return;
  }
}

function scrollWithinChapter(delta: 1 | -1): boolean {
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return false;
  const maxScroll = scroll.scrollHeight - scroll.clientHeight;
  if (maxScroll <= 0) return false;
  const step = Math.max(Math.round(scroll.clientHeight * KEY_SCROLL_RATIO), 1);
  const nextTop = Math.min(Math.max(scroll.scrollTop + delta * step, 0), maxScroll);
  if (nextTop === scroll.scrollTop) return false;
  scroll.scrollTop = nextTop;
  return true;
}

async function jumpToBoundary(
  readerDoc: ReaderDocument,
  edge: 'start' | 'end',
  scope: 'chapter' | 'book',
): Promise<void> {
  const scroll = document.getElementById('r-scroll');
  if (!scroll) return;
  if (scope === 'book') {
    await goToBookBoundary(readerDoc, edge);
    return;
  }
  if (continuous) {
    const sections = measureContinuousSections();
    continuous.sections = sections;
    const target = chapterBoundaryScrollTop(sections, scroll.scrollTop, scroll.clientHeight, edge);
    if (target !== null) {
      scroll.scrollTop = target;
      return;
    }
  }
  scroll.scrollTop = edge === 'start' ? 0 : scroll.scrollHeight - scroll.clientHeight;
}

async function goToBookBoundary(readerDoc: ReaderDocument, edge: 'start' | 'end'): Promise<void> {
  const ratio = edge === 'start' ? 0 : 1;
  if (!readerDoc.capabilities.reflowable && readerDoc.getTotalPages) {
    const total = await readerDoc.getTotalPages();
    if (total <= 0) return;
    await seekPage(readerDoc, currentPreferences, edge === 'start' ? 0 : total - 1, ratio);
    return;
  }
  if (!readerDoc.goToChapter || !readerDoc.getChapterCount) return;
  const count = await readerDoc.getChapterCount();
  if (count <= 0) return;
  await readerDoc.goToChapter(edge === 'start' ? 0 : count - 1);
  await renderChapter(readerDoc, currentPreferences, ratio);
  await syncLocator();
  await updateTocCurrent(readerDoc);
}

async function runExclusiveNavigation(task: () => Promise<void>): Promise<void> {
  keyboardNavBusy = true;
  try {
    await task();
  } finally {
    keyboardNavBusy = false;
  }
}

function runKeyboardNavigation(
  readerDoc: ReaderDocument,
  direction: 'next' | 'previous',
  pageScrollRatio?: number,
): Promise<void> {
  return runExclusiveNavigation(() =>
    navigateChapter(readerDoc, currentPreferences, direction, pageScrollRatio),
  );
}

const wheelPager = createWheelPager();
let wheelPagingReady = false;

/** En PDF/CBZ, un gesto de rueda que empieza en el borde de la página la pasa;
 *  hacia atrás se abre la página anterior por su final. */
function setupWheelPaging(): void {
  const scroll = document.getElementById('r-scroll');
  if (!scroll || wheelPagingReady) return;
  wheelPagingReady = true;
  scroll.addEventListener(
    'wheel',
    (event) => {
      const readerDoc = currentReaderDoc;
      if (!readerDoc || readerDoc.capabilities.reflowable || event.ctrlKey) return;
      const maxScroll = scroll.scrollHeight - scroll.clientHeight;
      const edges = { atStart: scroll.scrollTop <= 1, atEnd: scroll.scrollTop >= maxScroll - 1 };
      const delta = wheelDeltaPx(event.deltaY, event.deltaMode, scroll.clientHeight);
      const result = wheelPager.onWheel(delta, edges, event.timeStamp);
      if (result === null) return;
      event.preventDefault();
      if (result === 'swallow' || keyboardNavBusy) return;
      const forward = result === 'forward';
      void runKeyboardNavigation(readerDoc, forward ? 'next' : 'previous', forward ? 0 : 1);
    },
    { passive: false },
  );
}

/* ==========================================================================
   Drawer system
   ========================================================================== */

let currentPanel: string | null = null;
let lastPanel: { id: string; title: string } | null = null;

function openDrawer(panelId: string, title: string, options?: { scrim?: boolean }): void {
  const scrim = document.getElementById('scrim');
  const drawer = document.getElementById('drawer');
  const drawerTitle = document.getElementById('drawer-title');
  if (!scrim || !drawer) return;
  hideSelectionWidget();

  if (drawerTitle) drawerTitle.textContent = title;
  currentPanel = panelId;
  lastPanel = { id: panelId, title };

  document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
  const panel = document.getElementById(`panel-${panelId}`);
  if (panel) panel.classList.add('active');

  document.querySelectorAll('.r-btn[data-panel]').forEach((btn) => {
    btn.classList.toggle('on', (btn as HTMLElement).dataset.panel === panelId);
  });

  // El scrim bloquea el texto: los paneles auxiliares (notas) se abren sin él
  // para poder seguir seleccionando en la página.
  scrim.classList.toggle('show', options?.scrim !== false);
  drawer.classList.add('show');
}

function closeDrawer(): void {
  const scrim = document.getElementById('scrim');
  const drawer = document.getElementById('drawer');
  if (scrim) scrim.classList.remove('show');
  if (drawer) drawer.classList.remove('show');
  document.querySelectorAll('.r-btn[data-panel]').forEach((btn) => btn.classList.remove('on'));
  currentPanel = null;
}

function setupDrawer(): void {
  const scrim = document.getElementById('scrim');
  const drawerX = document.getElementById('drawer-x');
  if (scrim) scrim.addEventListener('click', closeDrawer);
  if (drawerX) drawerX.addEventListener('click', closeDrawer);

  document.querySelectorAll('.r-btn[data-panel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panelId = (btn as HTMLElement).dataset.panel;
      if (!panelId) return;
      if (currentPanel === panelId) {
        closeDrawer();
        return;
      }
      const titles: Record<string, string> = {
        info: t('reader.panel.info'),
        toc: t('reader.panel.toc'),
        search: t('reader.panel.search'),
        notes: t('reader.panel.notes'),
        settings: t('reader.panel.settings'),
      };
      openDrawer(panelId, titles[panelId] ?? panelId);
    });
  });

  setupDrawerGestures();
}

interface DrawerDrag {
  pointerId: number;
  mode: DragMode;
  startX: number;
  startY: number;
  startTs: number;
  active: boolean;
}

let drawerDrag: DrawerDrag | null = null;
let drawerGesturesBound = false;
let lastEdgeStealAt = 0;

/** Ancho de layout: window.innerWidth puede ser anómalo en el WebView Android. */
function layoutWidth(): number {
  return document.documentElement.clientWidth || window.innerWidth;
}

function startDrawerDrag(): void {
  const drawer = document.getElementById('drawer');
  if (drawer) drawer.style.transition = 'none';
  hideSelectionWidget();
}

function applyDrawerDrag(mode: DragMode, dx: number): void {
  const drawer = document.getElementById('drawer');
  const scrim = document.getElementById('scrim');
  if (!drawer) return;
  const progress = dragProgress(effectiveDelta(dx, mode), layoutWidth());
  const percent = mode === 'open' ? (1 - progress) * 100 : progress * 100;
  drawer.style.transform = `translateX(${percent}%)`;
  if (scrim && scrim.classList.contains('show')) {
    scrim.style.opacity = String(mode === 'open' ? progress : 1 - progress);
  }
}

function endDrawerDrag(mode: DragMode, commit: boolean): void {
  const drawer = document.getElementById('drawer');
  const scrim = document.getElementById('scrim');
  if (drawer) drawer.style.transition = '';
  if (scrim) scrim.style.opacity = '';
  if (drawer) drawer.style.transform = '';

  if (mode === 'open' && commit) {
    openDrawer(lastPanel?.id ?? 'info', lastPanel?.title ?? t('reader.panel.info'));
  }
  if (mode === 'close' && commit) {
    closeDrawer();
  }
}

function setupDrawerGestures(): void {
  const reader = document.getElementById('reader');
  if (!reader || drawerGesturesBound) return;
  drawerGesturesBound = true;

  reader.addEventListener('pointerdown', (event) => {
    if (drawerDrag) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const drawer = document.getElementById('drawer');
    if (!drawer) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    const target = event.target as HTMLElement | null;
    const inDrawer = target?.closest('#drawer, #scrim') !== null;
    const drawerOpen = drawer.classList.contains('show');

    if (drawerOpen) {
      if (!inDrawer) return;
      drawerDrag = {
        pointerId: event.pointerId,
        mode: 'close',
        startX: event.clientX,
        startY: event.clientY,
        startTs: performance.now(),
        active: false,
      };
      return;
    }
    if (inDrawer) return;
    if (!isInEdgeZone(event.clientX, layoutWidth())) return;
    drawerDrag = {
      pointerId: event.pointerId,
      mode: 'open',
      startX: event.clientX,
      startY: event.clientY,
      startTs: performance.now(),
      active: false,
    };
  });

  reader.addEventListener('pointermove', (event) => {
    if (!drawerDrag || event.pointerId !== drawerDrag.pointerId) return;
    const decision = classifyMove(
      drawerDrag.startX,
      drawerDrag.startY,
      event.clientX,
      event.clientY,
    );
    if (decision === 'undecided') return;
    if (decision === 'vertical') {
      drawerDrag = null;
      return;
    }
    if (!drawerDrag.active) {
      drawerDrag.active = true;
      startDrawerDrag();
    }
    applyDrawerDrag(drawerDrag.mode, event.clientX - drawerDrag.startX);
  });

  const finish = (event: PointerEvent): void => {
    if (!drawerDrag || event.pointerId !== drawerDrag.pointerId) return;
    const drag = drawerDrag;
    drawerDrag = null;
    if (!drag.active) return;
    const dx = event.clientX - drag.startX;
    const elapsed = Math.max(1, performance.now() - drag.startTs);
    const effective = effectiveDelta(dx, drag.mode);
    const progress = dragProgress(effective, layoutWidth());
    const velocity = gestureVelocity(effective, elapsed);
    endDrawerDrag(drag.mode, shouldCommit(progress, velocity));
  };

  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', (event) => {
    if (!drawerDrag || event.pointerId !== drawerDrag.pointerId) return;
    const drag = drawerDrag;
    drawerDrag = null;
    if (drag.mode === 'open') lastEdgeStealAt = performance.now();
    if (drag.active) endDrawerDrag(drag.mode, false);
  });
}

/* ==========================================================================
   Zen mode
   ========================================================================== */

function setupZen(): void {
  const zenBtn = document.getElementById('r-zen');
  const zenExit = document.getElementById('zen-exit');
  const reader = document.getElementById('reader');
  if (!reader) return;

  const toggleZen = () => reader.classList.toggle('zen');
  if (zenBtn) zenBtn.addEventListener('click', toggleZen);
  if (zenExit) zenExit.addEventListener('click', toggleZen);
}

/* ==========================================================================
   Settings: theme, font, size, line-height
   ========================================================================== */

function applySettingsToDom(): void {
  const reader = document.getElementById('reader');
  const page = document.getElementById('page');
  if (!reader || !page) return;

  const theme = webviewThemeFor(currentPreferences.theme);
  const font = webviewFontFor(currentPreferences.fontFamily);
  const sizePx = pixelSizeFor(currentPreferences.fontScale);
  const marginPx = marginToPx(currentPreferences.margin);

  reader.setAttribute('data-theme', theme);
  reader.setAttribute('data-font', font);
  page.style.setProperty('--read-size', `${sizePx}px`);
  page.style.setProperty('--read-lh', String(currentPreferences.lineHeight));
  page.style.setProperty('--read-margin', `${marginPx}px`);

  document.querySelectorAll('.sw[data-t]').forEach((sw) => {
    sw.classList.toggle('sel', (sw as HTMLElement).dataset.t === theme);
  });

  document.querySelectorAll('#sw-font button[data-f]').forEach((btn) => {
    btn.classList.toggle('sel', (btn as HTMLElement).dataset.f === font);
  });

  const sizeVal = document.getElementById('size-val');
  if (sizeVal) sizeVal.textContent = `${sizePx} px`;

  const lhButton = lineHeightToButton(currentPreferences.lineHeight);
  document.querySelectorAll('#sw-lh button[data-lh]').forEach((btn) => {
    btn.classList.toggle('sel', (btn as HTMLElement).dataset.lh === lhButton);
  });

  const marginInput = document.getElementById('margin-range') as HTMLInputElement | null;
  if (marginInput) {
    const value = String(marginPx);
    if (marginInput.value !== value) marginInput.value = value;
  }

  const marginVal = document.getElementById('margin-val');
  if (marginVal) marginVal.textContent = `${marginPx} px`;
}

function sendPreferencesToHost(): void {
  console.log(PREFERENCES_SENTINEL + JSON.stringify(currentPreferences));
}

function setupSettings(): void {
  const sizeDown = document.getElementById('size-down');
  const sizeUp = document.getElementById('size-up');

  // Theme swatches
  document.querySelectorAll('.sw[data-t]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const theme = themeFromWebview((sw as HTMLElement).dataset.t as WebviewTheme);
      currentPreferences = { ...currentPreferences, theme };
      applySettingsToDom();
      sendPreferencesToHost();
    });
  });

  // Font segmented
  document.querySelectorAll('#sw-font button[data-f]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fontFamily = (btn as HTMLElement).dataset.f === 'serif' ? 'serif' : 'sans';
      currentPreferences = { ...currentPreferences, fontFamily };
      applyLayoutPreferences({ refreshStyle: true });
      sendPreferencesToHost();
    });
  });

  // Size stepper
  if (sizeDown) {
    sizeDown.addEventListener('click', () => {
      currentPreferences = {
        ...currentPreferences,
        fontScale: stepFontScale(currentPreferences.fontScale, -1),
      };
      applyLayoutPreferences({ refreshStyle: false });
      sendPreferencesToHost();
    });
  }
  if (sizeUp) {
    sizeUp.addEventListener('click', () => {
      currentPreferences = {
        ...currentPreferences,
        fontScale: stepFontScale(currentPreferences.fontScale, 1),
      };
      applyLayoutPreferences({ refreshStyle: false });
      sendPreferencesToHost();
    });
  }

  // Line height segmented
  document.querySelectorAll('#sw-lh button[data-lh]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lineHeight = parseFloat((btn as HTMLElement).dataset.lh ?? '1.75');
      currentPreferences = { ...currentPreferences, lineHeight };
      applyLayoutPreferences({ refreshStyle: false });
      sendPreferencesToHost();
    });
  });

  // Margin slider
  const marginInput = document.getElementById('margin-range') as HTMLInputElement | null;
  if (marginInput) {
    const applyMargin = (persist: boolean) => {
      const margin = marginToPx(Number(marginInput.value));
      currentPreferences = { ...currentPreferences, margin };
      applyLayoutPreferences({ refreshStyle: true });
      if (persist) sendPreferencesToHost();
    };

    marginInput.addEventListener('input', () => applyMargin(false));
    marginInput.addEventListener('change', () => applyMargin(true));
  }

  applySettingsToDom();
}

function applyLayoutPreferences(options: { readonly refreshStyle: boolean }): void {
  void keepReadingPosition(async () => {
    applySettingsToDom();
    if (options.refreshStyle && currentReaderDoc) {
      await refreshReaderStyle(currentReaderDoc, currentPreferences);
    }
  });
}

/* ==========================================================================
   TOC rendering
   ========================================================================== */

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function renderTOC(readerDoc: ReaderDocument): Promise<void> {
  console.log(
    '[renderTOC] renderTOC() inició — doc:',
    (readerDoc as { constructor?: { name?: string } }).constructor?.name,
  );
  const tocPanel = document.getElementById('panel-toc');
  if (!tocPanel) {
    console.log('[renderTOC] panel-toc NO encontrado — abortando.');
    return;
  }

  // Check if the document supports TOC via capabilities or optional methods
  const doc = readerDoc as unknown as Record<string, unknown>;
  const getTocFn = (doc.getToc ?? doc.getTOC) as (() => Promise<TocTree>) | undefined;
  if (!getTocFn) {
    console.log('[renderTOC] getTocFn undefined — mostrando "No hay índice disponible."');
    tocPanel.innerHTML = `<p style="color:var(--chrome-fg-lo);font-size:14px">${t('reader.toc.empty')}</p>`;
    return;
  }
  const getToc = (): Promise<TocTree> => getTocFn.call(doc);

  try {
    const toc = await getToc();
    // Diagnóstico: siempre visible en la terminal del main (reenvía el webview)
    console.log(
      `[renderTOC] getToc() → ${toc.length} entradas` +
        (toc.length > 0
          ? ` | primera: "${toc[0]?.title}"`
          : ` (epub sin nav/ncx → spine fallback)`),
    );
    if (!toc || toc.length === 0) {
      tocPanel.innerHTML = `<p style="color:var(--chrome-fg-lo);font-size:14px">${t('reader.toc.empty')}</p>`;
      return;
    }

    let currentIndex = -1;
    const getCurrentIdxFn = doc.getCurrentChapterIndex as (() => Promise<number>) | undefined;
    const getCurrentIdx = getCurrentIdxFn
      ? (): Promise<number> => getCurrentIdxFn.call(doc)
      : undefined;
    if (getCurrentIdx) {
      try {
        currentIndex = await getCurrentIdx();
      } catch (error) {
        console.warn('[reader-entry] getCurrentChapterIndex falló:', error);
      }
    }

    const renderEntries = (entries: readonly TocNavEntry[], depth = 0): string => {
      if (depth > 48) return '';
      return entries
        .map((item: TocNavEntry, i: number) => {
          const isCurrent = item.chapterIndex !== undefined && item.chapterIndex === currentIndex;
          const pad = depth * 16;
          const safeTitle = escapeHtml(item.title ?? '');
          const hrefAttr = item.href != null ? ` data-href="${escapeHtml(String(item.href))}"` : '';
          const indexAttr =
            item.chapterIndex !== undefined ? ` data-index="${item.chapterIndex}"` : '';
          const childrenHtml =
            item.children && item.children.length > 0
              ? renderEntries(item.children, depth + 1)
              : '';
          return `<button class="toc-item${isCurrent ? ' current' : ''}" data-chapter="${i}"${indexAttr}${hrefAttr} style="padding-left:${pad}px">
              <span class="n">${i + 1}</span>
              <span class="t">${safeTitle}</span>
            </button>${childrenHtml}`;
        })
        .join('');
    };

    tocPanel.innerHTML = renderEntries(toc);

    tocPanel.querySelectorAll('.toc-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const el = btn as HTMLElement;
        try {
          const navigated = await navigateToTocEntry(readerDoc, el);
          if (!navigated) return;
          await renderChapter(readerDoc, currentPreferences);
          await syncLocator();
          await updateTocCurrent(readerDoc);
          closeDrawer();
        } catch (error) {
          console.error('[reader-entry] navegación por índice falló:', error);
          showToast(t('reader.toc.openFailed'));
        }
      });
    });
  } catch (error) {
    console.error('[reader-entry] renderTOC falló:', error);
    const message = error instanceof Error ? error.message : String(error);
    tocPanel.innerHTML =
      `<p style="color:var(--chrome-fg-lo);font-size:14px">${t('reader.toc.loadError')}</p>` +
      `<p style="color:var(--chrome-fg-lo);font-size:12px;opacity:0.7">${escapeHtml(message)}</p>`;
  }
}

async function navigateToTocEntry(readerDoc: ReaderDocument, el: HTMLElement): Promise<boolean> {
  const doc = readerDoc as unknown as Record<string, unknown>;
  const href = el.getAttribute('data-href');
  const goToTocHref = doc.goToTocHref as ((h: string) => Promise<unknown>) | undefined;

  if (href && goToTocHref) {
    try {
      await goToTocHref.call(doc, href);
      return true;
    } catch (error) {
      console.warn('[reader-entry] goToTocHref falló, reintento por índice:', href, error);
    }
  }

  const rawIndex = el.getAttribute('data-index');
  const idx = rawIndex !== null ? Number(rawIndex) : Number(el.dataset.chapter ?? '0');
  const goToChapter = doc.goToChapter as ((i: number) => Promise<unknown>) | undefined;
  if (!goToChapter || !Number.isFinite(idx)) return false;

  await goToChapter.call(doc, idx);
  return true;
}

async function updateTocCurrent(readerDoc: ReaderDocument): Promise<void> {
  const tocPanel = document.getElementById('panel-toc');
  if (!tocPanel) return;
  const doc = readerDoc as unknown as Record<string, unknown>;
  const getCurrentIdx = doc.getCurrentChapterIndex as (() => Promise<number>) | undefined;
  if (!getCurrentIdx) return;
  try {
    const currentIndex = await getCurrentIdx.call(doc);
    tocPanel.querySelectorAll('.toc-item').forEach((el) => {
      const c = el.getAttribute('data-index');
      el.classList.toggle('current', c !== null && Number(c) === currentIndex);
    });
  } catch {
    // ignore
  }
}

/* ==========================================================================
   Toast
   ========================================================================== */

function showToast(message: string): void {
  const toast = document.getElementById('toast');
  const toastTx = document.getElementById('toast-tx');
  if (!toast || !toastTx) return;
  toastTx.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

/* ==========================================================================
   Bookmark
   ========================================================================== */

function makeQueueKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function parseCurrentLocator(): ReaderLocator | null {
  return parseLocator(currentLocator);
}

function findBookmarkAtCurrentPosition(): ReaderBookmarkView | null {
  const current = parseCurrentLocator();
  if (!current) return null;
  return (
    currentBookmarks.find((b) => {
      const loc = parseLocator(b.locator);
      if (!loc) return false;
      return locatorsEqual(loc, current) || isSameDocumentPosition(loc, current);
    }) ?? null
  );
}

function refreshBookmarkButton(): void {
  const markBtn = document.getElementById('r-mark');
  if (!markBtn) return;
  markBtn.classList.toggle('on', findBookmarkAtCurrentPosition() !== null);
}

function enqueueBookmark(payload: { locator: string; label?: string }): void {
  const queue = window.__pendingBookmarks ?? [];
  if (!window.__pendingBookmarks) window.__pendingBookmarks = queue;
  queue.push({
    key: makeQueueKey(),
    locator: payload.locator,
    ...(payload.label !== undefined ? { label: payload.label } : {}),
  });
}

function enqueueBookmarkDelete(bookmarkId: string): void {
  const queue = window.__pendingBookmarkDeletes ?? [];
  if (!window.__pendingBookmarkDeletes) window.__pendingBookmarkDeletes = queue;
  if (!queue.includes(bookmarkId)) queue.push(bookmarkId);
}

function setupBookmark(): void {
  const markBtn = document.getElementById('r-mark');
  if (!markBtn) return;

  markBtn.addEventListener('click', () => {
    const existing = findBookmarkAtCurrentPosition();
    if (existing) {
      enqueueBookmarkDelete(existing.id);
      currentBookmarks = currentBookmarks.filter((b) => b.id !== existing.id);
      markBtn.classList.remove('on');
      showToast(t('reader.bookmark.removed'));
      return;
    }
    if (!currentLocator) return;
    enqueueBookmark({ locator: currentLocator });
    const optimistic: ReaderBookmarkView = {
      id: `local-${makeQueueKey()}`,
      locator: currentLocator,
      createdAt: Date.now(),
    };
    currentBookmarks = [...currentBookmarks, optimistic];
    markBtn.classList.add('on');
    showToast(t('reader.bookmark.added'));
  });

  refreshBookmarkButton();
}

/* ==========================================================================
   Back button
   ========================================================================== */

const CLOSE_SENTINEL = '__clio_back__';

const SEARCH_MAX_RESULTS = 200;
const SEARCH_DEBOUNCE_MS = 250;

interface SearchHit {
  readonly chapter: number;
  readonly start: number;
  readonly end: number;
}

let searchReady = false;
let searchToken = 0;
let searchHits: SearchHit[] = [];
const searchTextCache = new WeakMap<ReaderDocument, Map<number, string>>();

async function chapterSearchText(doc: ReaderDocument, idx: number): Promise<string> {
  let cache = searchTextCache.get(doc);
  if (!cache) {
    cache = new Map();
    searchTextCache.set(doc, cache);
  }
  const cached = cache.get(idx);
  if (cached !== undefined) return cached;
  const raw = doc.getChapterContentAt ? await doc.getChapterContentAt(idx) : '';
  const inert = document.implementation.createHTMLDocument('');
  inert.body.innerHTML = sanitizeHtml(raw);
  const text = getPlainText(inert.body);
  cache.set(idx, text);
  return text;
}

function renderSearchStatus(results: HTMLElement, message: string): void {
  results.innerHTML = `<p class="sres-status">${escapeHtml(message)}</p>`;
}

function renderSearchResults(
  results: HTMLElement,
  items: readonly { readonly chapter: number; readonly snippet: string }[],
): void {
  const summary =
    items.length >= SEARCH_MAX_RESULTS
      ? t('reader.search.limit', { count: SEARCH_MAX_RESULTS })
      : tp('reader.search.results', items.length);
  const rows = items
    .map(
      (item, i) =>
        `<button type="button" class="sres" data-hit="${i}">` +
        `<div class="loc">${escapeHtml(t('reader.chapterShort', { n: item.chapter + 1 }))}</div>` +
        `<div class="snip">${item.snippet}</div></button>`,
    )
    .join('');
  results.innerHTML = `<p class="sres-status">${escapeHtml(summary)}</p>${rows}`;
}

async function runSearch(query: string): Promise<void> {
  const results = document.getElementById('doc-results');
  const doc = currentReaderDoc;
  if (!results || !doc) return;
  const token = ++searchToken;
  searchHits = [];
  paintSearchHighlight(null);

  if (!isSearchableQuery(query)) {
    results.innerHTML = '';
    return;
  }
  if (!isContinuousDoc(doc) || !doc.getChapterCount) {
    renderSearchStatus(results, t('reader.search.unsupported'));
    return;
  }

  renderSearchStatus(results, t('reader.search.searching'));
  try {
    const count = await doc.getChapterCount();
    const hits: SearchHit[] = [];
    const items: { chapter: number; snippet: string }[] = [];
    for (let idx = 0; idx < count && hits.length < SEARCH_MAX_RESULTS; idx++) {
      const text = await chapterSearchText(doc, idx);
      if (token !== searchToken) return;
      const matches = findTextMatches(text, query, {
        maxMatches: SEARCH_MAX_RESULTS - hits.length,
      });
      for (const match of matches) {
        hits.push({ chapter: idx, start: match.start, end: match.end });
        items.push({
          chapter: idx,
          snippet:
            `…${escapeHtml(match.before)}<mark>${escapeHtml(match.match)}</mark>` +
            `${escapeHtml(match.after)}…`,
        });
      }
    }
    if (token !== searchToken) return;
    searchHits = hits;
    if (hits.length === 0) {
      renderSearchStatus(results, t('reader.search.noResults'));
      return;
    }
    renderSearchResults(results, items);
  } catch (error) {
    if (token !== searchToken) return;
    console.error('[reader-entry] búsqueda falló:', error);
    renderSearchStatus(results, t('reader.search.failed'));
  }
}

async function openSearchHit(hit: SearchHit | undefined): Promise<void> {
  const doc = currentReaderDoc;
  if (!hit || !doc?.goToChapter) return;
  try {
    await doc.goToChapter(hit.chapter);
    await renderChapter(doc, currentPreferences);
    const root = currentSectionElement() ?? document.getElementById('page');
    const range = root ? indexChapterText(root).rangeForOffsets(hit.start, hit.end) : null;
    paintSearchHighlight(range);
    range?.startContainer.parentElement?.scrollIntoView({ block: 'center' });
    await syncLocator();
    await updateTocCurrent(doc);
    closeDrawer();
  } catch (error) {
    console.error('[reader-entry] no se pudo abrir el resultado:', error);
    showToast(t('reader.toc.openFailed'));
  }
}

function resetSearch(): void {
  searchToken++;
  searchHits = [];
  paintSearchHighlight(null);
  const input = document.getElementById('doc-search') as HTMLInputElement | null;
  const results = document.getElementById('doc-results');
  if (input) input.value = '';
  if (results) results.innerHTML = '';
}

function setupSearch(): void {
  resetSearch();
  if (searchReady) return;
  const input = document.getElementById('doc-search') as HTMLInputElement | null;
  const results = document.getElementById('doc-results');
  if (!input || !results) return;
  searchReady = true;

  let debounce: ReturnType<typeof setTimeout> | null = null;
  const schedule = (delay: number): void => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => void runSearch(input.value), delay);
  };
  input.addEventListener('input', () => schedule(SEARCH_DEBOUNCE_MS));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') schedule(0);
  });
  results.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const row = target.closest<HTMLElement>('.sres');
    if (!row) return;
    void openSearchHit(searchHits[Number(row.dataset.hit)]);
  });
}

function setToolbarText(id: string, value: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.removeAttribute('data-i18n');
  el.textContent = value;
}

let linkNavigationReady = false;

function findFragmentTarget(fragment: string, scope: ParentNode): HTMLElement | null {
  const selector = `[id="${CSS.escape(fragment)}"], a[name="${CSS.escape(fragment)}"]`;
  return scope.querySelector<HTMLElement>(selector);
}

function scrollToFragment(fragment: string, scope?: Element | null): boolean {
  const page = document.getElementById('page');
  if (!page) return false;
  const target =
    (scope ? findFragmentTarget(fragment, scope) : null) ?? findFragmentTarget(fragment, page);
  if (!target) return false;
  target.scrollIntoView({ block: 'start' });
  return true;
}

async function followInternalLink(href: string, fragment?: string): Promise<void> {
  const readerDoc = currentReaderDoc;
  if (!readerDoc?.goToTocHref) return;
  try {
    await readerDoc.goToTocHref(href);
    await renderChapter(readerDoc, currentPreferences);
    if (fragment) scrollToFragment(fragment, currentSectionElement());
    await syncLocator();
    await updateTocCurrent(readerDoc);
  } catch (error) {
    console.warn('[reader-entry] enlace interno no resuelto:', href, error);
    showToast(t('reader.link.notFound'));
  }
}

async function followFragmentLink(fragment: string, anchor: Element): Promise<void> {
  if (scrollToFragment(fragment, anchor.closest('section.r-chapter'))) return;
  const readerDoc = currentReaderDoc;
  if (readerDoc?.format === 'md') {
    await followInternalLink(`#${fragment}`);
    return;
  }
  showToast(t('reader.link.notFound'));
}

function handleContentLinkClick(event: MouseEvent): void {
  if (event.button !== 0 || event.defaultPrevented) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest('a[href]');
  if (!anchor || !anchor.closest('#page')) return;
  event.preventDefault();

  const link = classifyReaderLink(anchor.getAttribute('href'));
  switch (link.kind) {
    case 'external':
      console.log(`${OPEN_URL_SENTINEL}${link.url}`);
      return;
    case 'fragment':
      void followFragmentLink(link.fragment, anchor);
      return;
    case 'internal':
      void followInternalLink(link.href, link.fragment);
      return;
    case 'ignore':
      return;
  }
}

function setupLinkNavigation(): void {
  if (linkNavigationReady) return;
  linkNavigationReady = true;
  document.addEventListener('click', handleContentLinkClick, true);
}

function setupBack(): void {
  const backBtn = document.getElementById('r-back');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      console.log(CLOSE_SENTINEL);
    });
  }
}

/**
 * Decide qué hace el back del sistema Android. RN (BackHandler) consume el
 * evento y llama aquí vía injectJavaScript para no perder el estado de la
 * activity.
 */
function handleSystemBack(): void {
  const drawer = document.getElementById('drawer');
  const reader = document.getElementById('reader');
  const action = resolveBackAction({
    drawerOpen: drawer?.classList.contains('show') ?? false,
    zenActive: reader?.classList.contains('zen') ?? false,
    edgeStealAt: lastEdgeStealAt,
    now: performance.now(),
  });
  lastEdgeStealAt = 0;
  if (action === 'close-drawer') {
    closeDrawer();
    return;
  }
  if (action === 'open-drawer') {
    openDrawer(lastPanel?.id ?? 'info', lastPanel?.title ?? t('reader.panel.info'));
    return;
  }
  if (action === 'exit-zen') {
    reader?.classList.remove('zen');
    return;
  }
  console.log(CLOSE_SENTINEL);
}

window.__clioHandleBack = handleSystemBack;

/* ==========================================================================
   Carga de documento
   ========================================================================== */

let readerAdapterFactory: ReaderFactory | null = null;

function getReaderAdapterFactory(): ReaderFactory {
  if (readerAdapterFactory) return readerAdapterFactory;
  const factory = new ReaderFactory();
  factory.register(new EpubReaderAdapter());
  factory.register(new PdfReaderAdapter());
  factory.register(new CbzReaderAdapter());
  factory.register(new MarkdownReaderAdapter());
  readerAdapterFactory = factory;
  return factory;
}

async function loadDocument(
  uri: string,
  format: SupportedFormat,
  preloadedData?: Uint8Array,
): Promise<ReaderDocument> {
  const doc = getReaderAdapterFactory().create({ uri, name: '' }, format);
  await doc.open(preloadedData);
  return doc;
}

/* ==========================================================================
   Entry point
   ========================================================================== */

let currentReaderDoc: ReaderDocument | null = null;
let currentPreferences: ReaderPreferences = DEFAULT_PREFERENCES;
let currentNotes: readonly ReaderNoteView[] = [];
let currentHighlights: readonly ReaderHighlightView[] = [];
let currentBookmarks: readonly ReaderBookmarkView[] = [];
let currentLocator: string = '';
let editingNoteId: string | null = null;
let activeNoteId: string | null = null;
let lastInitData: HostInitData | null = null;

interface HostInitData {
  readonly locale?: string;
  readonly preferences: ReaderPreferences;
  readonly fileDataB64: string;
  readonly metadata: {
    readonly bookId: string;
    readonly title: string;
    readonly author?: string;
    readonly coverImage?: string;
    readonly format: string;
    readonly rank: number;
  };
  readonly notes: readonly ReaderNoteView[];
  readonly highlights: readonly ReaderHighlightView[];
  readonly bookmarks?: readonly ReaderBookmarkView[];
}

interface ReaderNoteView {
  readonly id: string;
  readonly body: string;
  readonly createdAt: number;
  readonly locator: string;
  readonly selectedText?: string;
  readonly scope?: 'book';
}

interface ReaderHighlightView {
  readonly id: string;
  readonly color: string;
  readonly locator: string;
  readonly selectedText?: string;
}

interface ReaderBookmarkView {
  readonly id: string;
  readonly locator: string;
  readonly label?: string;
  readonly createdAt?: number;
}

interface PendingNoteItem {
  readonly key: string;
  readonly body: string;
  readonly locator: string;
  readonly selectedText?: string;
  readonly scope?: 'book';
}

interface PendingNoteUpdateItem {
  readonly key: string;
  readonly noteId: string;
  readonly body: string;
}

interface PendingHighlightItem {
  readonly key: string;
  readonly color: string;
  readonly locator: string;
  readonly selectedText?: string;
}

interface PendingBookmarkItem {
  readonly key: string;
  readonly locator: string;
  readonly label?: string;
}

declare global {
  interface Window {
    __pendingNotes?: PendingNoteItem[];
    __pendingNoteUpdates?: PendingNoteUpdateItem[];
    __pendingNoteDelete?: string | null;
    __pendingHighlights?: PendingHighlightItem[];
    __pendingHighlightDeletes?: string[];
    __pendingBookmarks?: PendingBookmarkItem[];
    __pendingBookmarkDeletes?: string[];
    __updateNotes?: (notes: readonly ReaderNoteView[]) => void;
    __updateHighlights?: (highlights: readonly ReaderHighlightView[]) => void;
    __updateBookmarks?: (bookmarks: readonly ReaderBookmarkView[]) => void;
    __noteSaved?: () => void;
    __noteError?: (message: string) => void;
    __highlightSaved?: () => void;
    __highlightError?: (message: string) => void;
    __bookmarkSaved?: () => void;
    __bookmarkError?: (message: string) => void;
    __goToChapter?: (idx: number, restoreRatio?: number, locatorJson?: string) => Promise<void>;
    __goToPage?: (page: number, scrollY?: number | null) => Promise<void>;
    __getCurrentLocator?: () => string | undefined;
    __updateRank?: (rank: number) => void;
    __clioHandleBack?: () => void;
  }
}

function renderInfoPanel(metadata: {
  title: string;
  author?: string;
  coverImage?: string;
  format: string;
  rank: number;
}): void {
  const panel = document.getElementById('panel-info');
  if (!panel) return;

  const rankValue = metadata.rank ?? 0;
  const gradId = `reader-half-star`;

  const authorLast = metadata.author ? (metadata.author.split(' ').pop() ?? '') : '';
  const glyphs = ['Η', 'Θ', 'Β', 'Α', 'C', '∞', 'H', '⁂', 'Μ', '❦', 'G', 'B', 'Σ', 'Ω', 'Δ', 'Φ'];
  let hash = 0;
  const idStr = metadata.title;
  for (let i = 0; i < idStr.length; i++) {
    hash = ((hash << 5) - hash + idStr.charCodeAt(i)) | 0;
  }
  const glyph = glyphs[Math.abs(hash) % glyphs.length];

  const palettes: [string, string][] = [
    ['#3a2e5c', '#6b4ea3'],
    ['#173a34', '#2f6d61'],
    ['#4a2b2b', '#8a3f3f'],
    ['#2c3a52', '#4a6a8a'],
    ['#453520', '#8a6a34'],
    ['#3a1f2e', '#7a3a55'],
  ];
  const palette = palettes[Math.abs(hash) % palettes.length]!;
  const pc1 = palette[0];
  const pc2 = palette[1];

  panel.innerHTML = `
    <div class="info-content">
      ${
        metadata.coverImage
          ? `<img src="${escapeHtml(metadata.coverImage)}" class="info-cover" alt="${t('reader.info.cover')}" />`
          : `<div class="info-cover-placeholder" style="background:linear-gradient(150deg,${pc1},${pc2})">
            <div class="info-cover-author">${escapeHtml(authorLast)}</div>
            <div class="info-cover-title">${escapeHtml(metadata.title)}</div>
            <div class="info-cover-glyph">${glyph}</div>
          </div>`
      }
      <h3 class="info-title">${escapeHtml(metadata.title)}</h3>
      ${metadata.author ? `<p class="info-author">${escapeHtml(metadata.author)}</p>` : ''}
      <p class="info-format">${t('reader.info.format', { format: metadata.format.toUpperCase() })}</p>
      <div class="info-rating">
        <svg width="0" height="0" style="position:absolute">
          <defs>
            <linearGradient id="${gradId}">
              <stop offset="50%" stop-color="var(--gold)" />
              <stop offset="50%" stop-color="var(--line)" />
            </linearGradient>
          </defs>
        </svg>
        <div class="info-stars" role="radiogroup" aria-label="${t('reader.info.ratingAria')}" data-rank="${rankValue}">
          ${[1, 2, 3, 4, 5]
            .map((s) => {
              const isHalf = rankValue >= s - 0.5 && rankValue < s;
              const isFull = rankValue >= s;
              const fillClass = isFull ? 'star-full' : isHalf ? 'star-half' : 'star-empty';
              return `<span class="star-btn ${fillClass}" data-star="${s}" role="radio" aria-checked="${isFull || isHalf}" aria-label="${tp('reader.info.star', s, { count: s })}">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="${isFull ? 'var(--gold)' : isHalf ? `url(#${gradId})` : 'var(--line)'}" stroke="none">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
            </span>`;
            })
            .join('')}
        </div>
        <span class="info-rank-value">${rankValue > 0 ? rankValue : ''}</span>
      </div>
    </div>
  `;

  const starsContainer = panel.querySelector('.info-stars');
  if (!starsContainer) return;

  const sendRankToHost = (newRank: number): void => {
    console.log('__clio_rank__' + JSON.stringify({ rank: newRank }));
  };

  const paintStars = (displayRank: number): void => {
    starsContainer.querySelectorAll('.star-btn').forEach((btn) => {
      const s = Number((btn as HTMLElement).dataset.star);
      const isHalf = displayRank >= s - 0.5 && displayRank < s;
      const isFull = displayRank >= s;
      btn.classList.toggle('star-full', isFull);
      btn.classList.toggle('star-half', isHalf && !isFull);
      btn.classList.toggle('star-empty', !isFull && !isHalf);
      const svg = btn.querySelector('svg');
      if (svg) {
        svg.setAttribute(
          'fill',
          isFull ? 'var(--gold)' : isHalf ? `url(#${gradId})` : 'var(--line)',
        );
      }
      btn.setAttribute('aria-checked', String(isFull || isHalf));
    });
    const rankValueEl = panel.querySelector('.info-rank-value');
    if (rankValueEl) rankValueEl.textContent = displayRank > 0 ? String(displayRank) : '';
  };

  const commitRank = (newRank: number): void => {
    starsContainer.setAttribute('data-rank', String(newRank));
    paintStars(newRank);
    sendRankToHost(newRank);
  };

  starsContainer.addEventListener('mousemove', (e: Event) => {
    const me = e as MouseEvent;
    const target = (me.target as HTMLElement).closest('.star-btn');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const x = me.clientX - rect.left;
    const starIndex = Number((target as HTMLElement).dataset.star);
    const hoverRank = x < rect.width / 2 ? starIndex - 0.5 : starIndex;
    paintStars(hoverRank);
  });

  starsContainer.addEventListener('mouseleave', () => {
    const current = Number(starsContainer.getAttribute('data-rank')) || 0;
    paintStars(current);
  });

  starsContainer.addEventListener('click', (e: Event) => {
    const me = e as MouseEvent;
    const target = (me.target as HTMLElement).closest('.star-btn');
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const x = me.clientX - rect.left;
    const starIndex = Number((target as HTMLElement).dataset.star);
    const clickedRank = x < rect.width / 2 ? starIndex - 0.5 : starIndex;
    const currentRank = Number(starsContainer.getAttribute('data-rank')) || 0;
    const newRank = clickedRank === currentRank ? 0 : clickedRank;
    commitRank(newRank);
  });
}

type NotesDrawerEntry =
  | { kind: 'note'; note: ReaderNoteView; anchorStart: number }
  | { kind: 'highlight'; highlight: ReaderHighlightView; anchorStart: number };

function anchorStartOf(locator: ReaderLocator): number {
  return 'anchor' in locator && locator.anchor !== undefined
    ? locator.anchor.start
    : Number.MAX_SAFE_INTEGER;
}

const NOTE_ACTION_ICONS = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  delete:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
} as const;

function noteActionsHtml(n: ReaderNoteView): string {
  return `
      <div class="note-actions">
        <button class="note-edit" data-note-id="${n.id}" data-note-body="${escapeHtml(n.body)}" title="${t('reader.note.edit')}" aria-label="${t('reader.note.edit')}">${NOTE_ACTION_ICONS.edit}</button>
        <button class="note-delete" data-note-id="${n.id}" title="${t('reader.note.delete')}" aria-label="${t('reader.note.delete')}">${NOTE_ACTION_ICONS.delete}</button>
      </div>`;
}

function generalNotesHtml(notes: readonly ReaderNoteView[]): string {
  const general = notes.filter((n) => n.scope === 'book');
  if (general.length === 0) return '';
  const cards = [...general]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(
      (n) => `
    <div class="note general${n.id === activeNoteId ? ' active' : ''}" data-note-id="${n.id}" data-note-scope="book">
      <div class="ntx">${escapeHtml(n.body)}</div>${noteActionsHtml(n)}
    </div>`,
    )
    .join('');
  return `<h3 class="notes-section-title">${t('reader.notes.general')}</h3>${cards}<h3 class="notes-section-title">${t('reader.notes.here')}</h3>`;
}

function renderNotesList(notes: readonly ReaderNoteView[]): void {
  const list = document.getElementById('notes-list');
  if (!list) return;

  const generalHtml = generalNotesHtml(notes);
  // El locator lleva la posición vertical, así que comparamos por documento (capítulo).
  const activeLocator = parseLocator(currentLocator);
  if (!activeLocator) {
    list.innerHTML = `${generalHtml}<p class="notes-empty">${t('reader.notes.empty')}</p>`;
    bindNotesListActions(list);
    return;
  }

  const entries: NotesDrawerEntry[] = [];
  for (const note of notes) {
    if (note.scope === 'book') continue;
    const noteLocator = parseLocator(note.locator);
    if (noteLocator && isSameDocumentPosition(noteLocator, activeLocator)) {
      entries.push({ kind: 'note', note, anchorStart: anchorStartOf(noteLocator) });
    }
  }
  for (const highlight of currentHighlights) {
    const hiLocator = parseLocator(highlight.locator);
    if (hiLocator && isSameDocumentPosition(hiLocator, activeLocator)) {
      entries.push({
        kind: 'highlight',
        highlight,
        anchorStart: anchorStartOf(hiLocator),
      });
    }
  }
  entries.sort((a, b) => a.anchorStart - b.anchorStart);

  if (entries.length === 0) {
    list.innerHTML = `${generalHtml}<p class="notes-empty">${t('reader.notes.empty')}</p>`;
    bindNotesListActions(list);
    return;
  }

  list.innerHTML =
    generalHtml +
    entries
      .map((entry) => {
        if (entry.kind === 'note') {
          const n = entry.note;
          return `
    <div class="note${n.id === activeNoteId ? ' active' : ''}" data-note-id="${n.id}">
      ${n.selectedText ? `<div class="nquote">“${escapeHtml(n.selectedText)}”</div>` : ''}
      <div class="ntx">${escapeHtml(n.body)}</div>${noteActionsHtml(n)}
    </div>
  `;
        }
        const h = entry.highlight;
        return `
    <div class="note hl" data-hl-id="${h.id}" style="--hl-color:${h.color}">
      <div class="hl-label">
        <span class="hl-swatch" style="background:${h.color}"></span>${t('reader.highlight.label')}
      </div>
      ${h.selectedText ? `<div class="nquote">“${escapeHtml(h.selectedText)}”</div>` : ''}
      <div class="note-actions">
        <button class="hl-delete" data-hl-id="${h.id}" title="${t('reader.highlight.delete')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
    </div>
  `;
      })
      .join('');
  bindNotesListActions(list);
}

/** Entra o sale del modo edición del panel de notas. */
function setEditingNote(noteId: string | null): void {
  editingNoteId = noteId;
  const saveBtn = document.getElementById('note-save');
  if (saveBtn) saveBtn.textContent = t(noteId ? 'reader.update' : 'reader.saveNote');
  const generalBtn = document.getElementById('note-save-general');
  if (generalBtn) generalBtn.hidden = noteId !== null;
}

function bindNotesListActions(list: HTMLElement): void {
  list.querySelectorAll('.note').forEach((card) => {
    card.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('.note-actions')) return;
      if ((card as HTMLElement).dataset.noteScope === 'book') return;
      const noteId = (card as HTMLElement).dataset.noteId;
      const highlightId = (card as HTMLElement).dataset.hlId;
      if (noteId) void jumpToNote(noteId);
      else if (highlightId) void jumpToHighlight(highlightId);
    });
  });

  list.querySelectorAll('.note-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      const noteId = (btn as HTMLElement).dataset.noteId;
      if (noteId) deleteNoteFromDrawer(noteId);
    });
  });

  list.querySelectorAll('.note-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const noteId = (btn as HTMLElement).dataset.noteId;
      const noteBody = (btn as HTMLElement).dataset.noteBody ?? '';
      if (noteId) {
        resetPendingSelection();
        setEditingNote(noteId);
        const input = document.getElementById('note-input') as HTMLTextAreaElement | null;
        if (input) input.value = noteBody;
        const isGeneral = currentNotes.some((n) => n.id === noteId && n.scope === 'book');
        if (isGeneral) input?.focus();
        else void jumpToNote(noteId);
      }
    });
  });

  list.querySelectorAll('.hl-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      const highlightId = (btn as HTMLElement).dataset.hlId;
      if (highlightId) deleteHighlightFromDrawer(highlightId);
    });
  });
}

/* ==========================================================================
   Anclaje de notas al texto seleccionado
   ========================================================================== */

let pendingSelection: {
  quote: string;
  anchor: TextAnchor;
  locator: ReaderLocator;
  rect: DOMRect | null;
} | null = null;
let ignoreSelectionEvents = false;
let pendingSelectionSeq = 0;
let selectionGate: SelectionGate | null = null;

/** Resuelve el rango del capítulo que cubre una nota y lo trae a la vista. */
function scrollToAnchorRange(range: Range, recovered: boolean, kind: 'nota' | 'resaltado'): void {
  const rect = range.getBoundingClientRect();
  const scroll = document.getElementById('r-scroll');
  if (scroll) {
    scroll.scrollTop += rect.top - scroll.clientHeight / 3;
  }
  paintActiveNoteHighlight(range);
  if (recovered) {
    showToast(
      kind === 'nota' ? t('reader.anchor.noteRelocated') : t('reader.anchor.highlightRelocated'),
    );
  } else {
    showToast(kind === 'nota' ? t('reader.anchor.noteFound') : t('reader.anchor.highlightFound'));
  }
}

/** Lleva la vista al texto anclado en el locator, si su capítulo ya está cargado. */
function revealLocator(
  locator: ReaderLocator,
  selectedText?: string,
  kind: 'nota' | 'resaltado' = 'nota',
): void {
  if (!document.getElementById('page') || !hasTextAnchor(locator)) return;

  const root = anchorRootForLocator(locator);
  if (!root) {
    paintActiveNoteHighlight(null);
    showToast(
      kind === 'nota' ? t('reader.anchor.noteMissing') : t('reader.anchor.highlightMissing'),
    );
    return;
  }

  const found = resolveAnchorRange(indexChapterText(root), locator, selectedText);
  if (!found) {
    paintActiveNoteHighlight(null);
    showToast(
      kind === 'nota' ? t('reader.anchor.noteMissing') : t('reader.anchor.highlightMissing'),
    );
    return;
  }
  scrollToAnchorRange(found.range, found.recovered, kind);
}

async function jumpToNote(noteId: string): Promise<void> {
  const note = currentNotes.find((n) => n.id === noteId);
  const locator = note ? parseLocator(note.locator) : null;
  if (!note || !locator || !currentReaderDoc) return;

  activeNoteId = noteId;
  const current = parseLocator(currentLocator);
  if (current && isSameDocumentPosition(current, locator)) {
    revealLocator(locator, note.selectedText);
    renderNotesList(currentNotes);
    return;
  }

  const order = 'positionOrder' in locator ? locator.positionOrder : undefined;
  if (typeof order === 'number' && currentReaderDoc.goToChapter) {
    try {
      await currentReaderDoc.goToChapter(order);
      await renderChapter(currentReaderDoc, currentPreferences);
      await syncLocator();
      revealLocator(locator, note.selectedText);
      renderNotesList(currentNotes);
      return;
    } catch (error) {
      if (isRecoverableNavigationError(error)) return;
      throw error;
    }
  }

  if (locator.format === 'pdf' || locator.format === 'cbz') {
    const goToPage = (currentReaderDoc as unknown as Record<string, unknown>).goToPage as
      ((i: number) => Promise<ReaderLocator>) | undefined;
    if (typeof goToPage === 'function') {
      await goToPage.call(currentReaderDoc, locator.page - 1);
      await renderChapter(currentReaderDoc, currentPreferences);
      await syncLocator();
      renderNotesList(currentNotes);
      return;
    }
  }

  showToast(t('reader.note.otherChapter'));
}

async function jumpToHighlight(highlightId: string): Promise<void> {
  const highlight = currentHighlights.find((h) => h.id === highlightId);
  const locator = highlight ? parseLocator(highlight.locator) : null;
  if (!highlight || !locator || !currentReaderDoc) return;

  const current = parseLocator(currentLocator);
  if (current && isSameDocumentPosition(current, locator)) {
    revealLocator(locator, highlight.selectedText, 'resaltado');
    renderNotesList(currentNotes);
    return;
  }

  const order = 'positionOrder' in locator ? locator.positionOrder : undefined;
  if (typeof order === 'number' && currentReaderDoc.goToChapter) {
    try {
      await currentReaderDoc.goToChapter(order);
      await renderChapter(currentReaderDoc, currentPreferences);
      await syncLocator();
      revealLocator(locator, highlight.selectedText, 'resaltado');
      renderNotesList(currentNotes);
      return;
    } catch (error) {
      if (isRecoverableNavigationError(error)) return;
      throw error;
    }
  }

  showToast(t('reader.highlight.otherChapter'));
}

function deleteNoteFromDrawer(noteId: string): void {
  window.__pendingNoteDelete = noteId;
  currentNotes = currentNotes.filter((n) => n.id !== noteId);
  renderNotesList(currentNotes);
  showToast(t('reader.note.deleteQueued'));
}

function deleteHighlightFromDrawer(highlightId: string): void {
  enqueueHighlightDelete(highlightId);
  currentHighlights = currentHighlights.filter((h) => h.id !== highlightId);
  refreshHighlightHighlights();
  renderNotesList(currentNotes);
  showToast(t('reader.highlight.queuedDelete'));
}

/** Resalta en las secciones cargadas todas las notas ancladas a texto. */
function refreshNoteHighlights(): void {
  const roots = anchorRoots();
  const active = parseLocator(currentLocator);
  if (roots.length === 0 || !active) {
    paintNoteHighlights([]);
    return;
  }

  const ranges: Range[] = [];
  for (const root of roots) {
    const sectionActive =
      root.index >= 0 && (active.format === 'epub' || active.format === 'md')
        ? { ...active, positionOrder: root.index }
        : active;
    const index = indexChapterText(root.el);
    for (const note of currentNotes) {
      const locator = parseLocator(note.locator);
      if (!locator || !isSameDocumentPosition(locator, sectionActive)) continue;
      const found = resolveAnchorRange(index, locator, note.selectedText);
      if (found) ranges.push(found.range);
    }
  }
  paintNoteHighlights(ranges);
}

/** Pinta en las secciones cargadas los resaltados de usuario del color de cada uno. */
function refreshHighlightHighlights(): void {
  const roots = anchorRoots();
  const active = parseLocator(currentLocator);
  if (roots.length === 0 || !active) {
    clearHighlightRanges();
    return;
  }

  const byName: Record<string, Range[]> = {};
  for (const root of roots) {
    const sectionActive =
      root.index >= 0 && (active.format === 'epub' || active.format === 'md')
        ? { ...active, positionOrder: root.index }
        : active;
    const index = indexChapterText(root.el);
    for (const highlight of currentHighlights) {
      const locator = parseLocator(highlight.locator);
      if (!locator || !isSameDocumentPosition(locator, sectionActive)) continue;
      const name = highlightRegistryName(highlight.color);
      if (!name) continue;
      const found = resolveAnchorRange(index, locator, highlight.selectedText);
      if (!found) continue;
      if (!byName[name]) byName[name] = [];
      byName[name]!.push(found.range);
    }
  }
  paintHighlightRanges(byName);
}

function setupNoteSelection(): void {
  const content = document.getElementById('page');
  if (!content) return;

  // El panel de notas espera a que el gesto termine: reaccionar a media
  // selección la corta y no permite seleccionar un párrafo.
  const gate = createSelectionGate(SELECTION_SETTLE_MS, () => applyPendingSelection());

  window.addEventListener('pointerdown', () => gate.pointerDown());
  window.addEventListener('pointerup', () => gate.pointerUp());
  window.addEventListener('pointercancel', () => gate.pointerCancel());

  document.addEventListener('selectionchange', () => {
    if (ignoreSelectionEvents) return;
    gate.request();
  });

  selectionGate = gate;
}

function applyPendingSelection(): void {
  const root = selectionAnchorRoot();
  const selection = root ? captureSelection(root) : null;
  if (!selection) {
    // La selección volvió a colapsar (clic en blanco): quitar el widget.
    hideSelectionWidget();
    return;
  }

  const seq = ++pendingSelectionSeq;
  const visibleSelection = window.getSelection();
  const rect =
    visibleSelection && !visibleSelection.isCollapsed && visibleSelection.rangeCount > 0
      ? visibleSelection.getRangeAt(0).getBoundingClientRect()
      : null;

  void (async () => {
    const chapterIdx = continuous && root ? Number(root.dataset.chapterIdx) : NaN;
    if (Number.isFinite(chapterIdx)) await syncAdapterToSection(chapterIdx);

    const locator = currentReaderDoc ? await currentReaderDoc.getLocator() : null;
    if (!locator || seq !== pendingSelectionSeq) return;
    if (currentPanel === 'notes' && pendingSelection?.quote === selection.quote) return;
    pendingSelection = {
      quote: selection.quote,
      anchor: selection.anchor,
      locator: withTextAnchor(locator, selection.anchor),
      rect,
    };
    setEditingNote(null);
    renderSelectionPreview();
    if (currentPanel === 'notes') return;
    showSelectionWidget();
  })();
}

/* --- Widget flotante de selección (resaltar / nota) --- */

function hideSelectionWidget(): void {
  const widget = document.getElementById('sel-widget');
  if (widget) widget.hidden = true;
}

function clampWidget(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function selectionRect(): DOMRect | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  return selection.getRangeAt(0).getBoundingClientRect();
}

/** Highlight persistido cuyo ancla cubre el ancla seleccionada (mismo capítulo). */
function findHighlightForAnchor(anchor: TextAnchor): ReaderHighlightView | null {
  const active = pendingSelection?.locator ?? parseLocator(currentLocator);
  for (const highlight of currentHighlights) {
    const locator = parseLocator(highlight.locator);
    if (!locator || (locator.format !== 'epub' && locator.format !== 'md')) continue;
    const hlAnchor = locator.anchor;
    if (!hlAnchor) continue;
    if (active && !isSameDocumentPosition(locator, active)) continue;
    if (hlAnchor.start <= anchor.start && hlAnchor.end >= anchor.end) return highlight;
  }
  return null;
}

function showSelectionWidget(): void {
  const widget = document.getElementById('sel-widget');
  if (!widget) return;
  if (!pendingSelection) {
    widget.hidden = true;
    return;
  }

  const existing = findHighlightForAnchor(pendingSelection.anchor);
  const locator = parseLocator(JSON.stringify(pendingSelection.locator));
  const supportsHighlight = locator?.format === 'epub' || locator?.format === 'md';

  const colorsRow = document.getElementById('sel-colors');
  const deleteBtn = document.getElementById('sel-delete');
  if (colorsRow) colorsRow.hidden = !supportsHighlight;
  if (deleteBtn) deleteBtn.hidden = !existing;

  widget.querySelectorAll('.sel-color').forEach((btn) => {
    btn.classList.toggle('sel', (btn as HTMLElement).dataset.color === existing?.color);
  });

  const rect = pendingSelection.rect ?? selectionRect();
  if (!rect) {
    widget.hidden = true;
    return;
  }

  widget.hidden = false;
  const bounds = widget.getBoundingClientRect();
  const gap = 10;
  const left = clampWidget(
    rect.left + rect.width / 2 - bounds.width / 2,
    gap,
    Math.max(gap, window.innerWidth - bounds.width - gap),
  );
  // En Android la toolbar nativa de selección aparece sobre el texto y taparía
  // el widget; se posiciona debajo de la selección (los tiradores quedan encima
  // del borde superior). Fuera de Android se mantiene arriba.
  const preferBelow = /Android/i.test(navigator.userAgent);
  let top: number;
  if (preferBelow) {
    top = rect.bottom + gap;
    if (top + bounds.height > window.innerHeight - gap) {
      top = rect.top - bounds.height - gap;
    }
  } else {
    top = rect.top - bounds.height - gap;
    if (top < gap) top = rect.bottom + gap;
  }
  widget.style.left = `${left}px`;
  widget.style.top = `${top}px`;
}

function enqueueHighlight(payload: {
  color: string;
  locator: string;
  selectedText?: string;
}): void {
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const queue = window.__pendingHighlights ?? [];
  if (!window.__pendingHighlights) window.__pendingHighlights = queue;
  const item: PendingHighlightItem = {
    key,
    color: payload.color,
    locator: payload.locator,
    ...(payload.selectedText !== undefined ? { selectedText: payload.selectedText } : {}),
  };
  queue.push(item);

  // Pintado optimista: el host reconcilia con el ID real al drenar la cola.
  const optimistic: ReaderHighlightView = {
    id: `local-${key}`,
    color: payload.color,
    locator: payload.locator,
    ...(payload.selectedText !== undefined ? { selectedText: payload.selectedText } : {}),
  };
  currentHighlights = [...currentHighlights, optimistic];
  refreshHighlightHighlights();
}

function enqueueHighlightDelete(id: string): void {
  const deletes = window.__pendingHighlightDeletes ?? [];
  if (!window.__pendingHighlightDeletes) window.__pendingHighlightDeletes = deletes;
  deletes.push(id);
}

function createHighlightFromSelection(color: string): void {
  if (!pendingSelection || !highlightRegistryName(color)) return;
  const existing = findHighlightForAnchor(pendingSelection.anchor);
  if (existing) {
    enqueueHighlightDelete(existing.id);
    currentHighlights = currentHighlights.filter((h) => h.id !== existing.id);
  }
  enqueueHighlight({
    color,
    locator: JSON.stringify(pendingSelection.locator),
    selectedText: pendingSelection.quote,
  });
  showToast(existing ? t('reader.highlight.queuedUpdate') : t('reader.highlight.queued'));
  clearSelection();
}

function deleteHighlightFromSelection(): void {
  if (!pendingSelection) return;
  const existing = findHighlightForAnchor(pendingSelection.anchor);
  if (!existing) {
    hideSelectionWidget();
    return;
  }
  enqueueHighlightDelete(existing.id);
  currentHighlights = currentHighlights.filter((h) => h.id !== existing.id);
  refreshHighlightHighlights();
  showToast(t('reader.highlight.deletedQueued'));
  clearSelection();
}

function setupSelectionWidget(): void {
  const widget = document.getElementById('sel-widget');
  if (!widget) return;

  widget.querySelectorAll('.sel-color').forEach((btn) => {
    const color = (btn as HTMLElement).dataset.color;
    if (!color) return;
    (btn as HTMLButtonElement).style.backgroundColor = color;
    (btn as HTMLButtonElement).onclick = () => createHighlightFromSelection(color);
  });

  const noteBtn = document.getElementById('sel-note');
  if (noteBtn) {
    noteBtn.onclick = () => {
      if (!pendingSelection) return;
      renderSelectionPreview();
      hideSelectionWidget();
      // Sin scrim: el texto sigue siendo seleccionable con el panel abierto.
      openDrawer('notes', 'Notas', { scrim: false });
    };
  }

  const deleteBtn = document.getElementById('sel-delete');
  if (deleteBtn) deleteBtn.onclick = () => deleteHighlightFromSelection();
}

function renderSelectionPreview(): void {
  const preview = document.getElementById('note-quote');
  if (!preview) return;

  if (!pendingSelection) {
    preview.classList.remove('show');
    preview.innerHTML = '';
    return;
  }

  preview.innerHTML = `
    <span class="nquote-text">“${escapeHtml(pendingSelection.quote)}”</span>
    <button class="nquote-clear" id="note-quote-clear" title="${t('reader.note.quoteClear')}">×</button>
  `;
  preview.classList.add('show');

  document.getElementById('note-quote-clear')?.addEventListener('click', () => {
    clearSelection();
  });
}

function resetPendingSelection(): void {
  pendingSelection = null;
  renderSelectionPreview();
}

function clearSelection(): void {
  pendingSelectionSeq++;
  selectionGate?.cancel();
  resetPendingSelection();
  hideSelectionWidget();
  ignoreSelectionEvents = true;
  window.getSelection()?.removeAllRanges();
  setTimeout(() => {
    ignoreSelectionEvents = false;
  }, 0);
  renderNotesList(currentNotes);
  refreshNoteHighlights();
  refreshHighlightHighlights();
  paintActiveNoteHighlight(null);
  activeNoteId = null;
}

function enqueueNote(payload: {
  body: string;
  locator: string;
  selectedText?: string;
  scope?: 'book';
}): void {
  const queue = window.__pendingNotes ?? [];
  if (!window.__pendingNotes) window.__pendingNotes = queue;
  queue.push({
    key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    body: payload.body,
    locator: payload.locator,
    ...(payload.selectedText !== undefined ? { selectedText: payload.selectedText } : {}),
    ...(payload.scope ? { scope: payload.scope } : {}),
  });
}

function enqueueNoteUpdate(payload: { noteId: string; body: string }): void {
  const queue = window.__pendingNoteUpdates ?? [];
  if (!window.__pendingNoteUpdates) window.__pendingNoteUpdates = queue;
  queue.push({
    key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    noteId: payload.noteId,
    body: payload.body,
  });
}

function setupNotes(): void {
  const saveBtn = document.getElementById('note-save');
  const input = document.getElementById('note-input') as HTMLTextAreaElement | null;

  if (saveBtn && input) {
    saveBtn.addEventListener('click', () => {
      const body = input.value.trim();
      if (!body) return;
      if (editingNoteId) {
        enqueueNoteUpdate({ noteId: editingNoteId, body });
        setEditingNote(null);
        showToast(t('reader.note.updateQueued'));
      } else if (pendingSelection) {
        enqueueNote({
          body,
          locator: JSON.stringify(pendingSelection.locator),
          selectedText: pendingSelection.quote,
        });
        showToast(t('reader.note.queuedAnchored'));
      } else {
        enqueueNote({ body, locator: currentLocator });
        showToast(t('reader.note.queued'));
      }
      input.value = '';
      clearSelection();
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        saveBtn.click();
      }
    });

    document.getElementById('note-save-general')?.addEventListener('click', () => {
      const body = input.value.trim();
      if (!body) {
        input.focus();
        return;
      }
      enqueueNote({ body, locator: currentLocator, scope: 'book' });
      showToast(t('reader.note.queuedGeneral'));
      input.value = '';
      clearSelection();
    });
  }

  renderSelectionPreview();
  renderNotesList(currentNotes);
  refreshNoteHighlights();
  refreshHighlightHighlights();
}

async function main(): Promise<void> {
  setLocale(detectLocale(navigator.language));
  applyStaticTranslations(document);
  setUIState({ type: 'loading' });

  try {
    const { uri, format } = parseQueryParams();

    (window as unknown as Record<string, unknown>).__initFromHost = async (
      data: HostInitData,
    ): Promise<boolean> => {
      lastInitData = data;
      const hostLocale = coerceLocale(data.locale);
      if (hostLocale) {
        setLocale(hostLocale);
        applyStaticTranslations(document);
      }
      try {
        const binary = atob(data.fileDataB64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }

        currentPreferences = data.preferences;
        currentNotes = data.notes ?? [];
        currentHighlights = data.highlights ?? [];
        currentBookmarks = data.bookmarks ?? [];
        continuous = null;
        resetImageBlobUrls();
        currentReaderDoc = await loadDocument(uri, format, bytes);

        const readerEl = document.getElementById('reader');
        if (readerEl) {
          readerEl.classList.toggle('fixed-layout', !currentReaderDoc.capabilities.reflowable);
        }

        // Populate toolbar with real metadata
        setToolbarText('r-book-title', data.metadata.title);
        setToolbarText('r-author', data.metadata.author ?? '');

        setUIState({ type: 'content' });
        setupNavigation(currentReaderDoc, currentPreferences);
        setupKeyboardNavigation();
        setupWheelPaging();
        setupProgressBar(currentReaderDoc, currentPreferences);
        await renderChapter(currentReaderDoc, currentPreferences);
        await syncLocator();
        setupDrawer();
        setupZen();
        setupSettings();
        setupBookmark();
        setupBack();
        setupLinkNavigation();
        setupSearch();
        await renderTOC(currentReaderDoc);
        renderInfoPanel(data.metadata);
        setupNoteSelection();
        setupSelectionWidget();
        setupNotes();
        refreshBookmarkButton();
        return true;
      } catch (error) {
        console.error('[reader-entry] no se pudo abrir el libro:', error);
        setUIState({ type: 'error', message: openErrorMessage(error) });
        return false;
      }
    };

    /* --- Palette injection from host --- */
    (window as unknown as Record<string, unknown>).__applyPalette = (cssVars: string) => {
      let style = document.getElementById('palette-injected') as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement('style');
        style.id = 'palette-injected';
        document.head.appendChild(style);
      }
      style.textContent = `:root { ${cssVars} }`;
    };

    /* --- Notes update from host --- */
    window.__updateNotes = (notes: readonly ReaderNoteView[]) => {
      currentNotes = notes;
      renderNotesList(currentNotes);
      refreshNoteHighlights();
      refreshHighlightHighlights();
    };

    /* --- Highlights update from host --- */
    window.__updateHighlights = (highlights: readonly ReaderHighlightView[]) => {
      currentHighlights = highlights;
      refreshHighlightHighlights();
      renderNotesList(currentNotes);
    };

    /* --- Bookmarks update from host --- */
    window.__updateBookmarks = (bookmarks: readonly ReaderBookmarkView[]) => {
      currentBookmarks = bookmarks;
      refreshBookmarkButton();
    };

    /* --- Rank update from host --- */
    window.__updateRank = (newRank: number) => {
      const panel = document.getElementById('panel-info');
      if (!panel) return;
      const starsContainer = panel.querySelector('.info-stars');
      if (!starsContainer) return;
      starsContainer.setAttribute('data-rank', String(newRank));
      const gradId = 'reader-half-star';
      starsContainer.querySelectorAll('.star-btn').forEach((btn) => {
        const s = Number((btn as HTMLElement).dataset.star);
        const isHalf = newRank >= s - 0.5 && newRank < s;
        const isFull = newRank >= s;
        btn.classList.toggle('star-full', isFull);
        btn.classList.toggle('star-half', isHalf && !isFull);
        btn.classList.toggle('star-empty', !isFull && !isHalf);
        const svg = btn.querySelector('svg');
        if (svg) {
          svg.setAttribute(
            'fill',
            isFull ? 'var(--gold)' : isHalf ? `url(#${gradId})` : 'var(--line)',
          );
        }
        btn.setAttribute('aria-checked', String(isFull || isHalf));
      });
      const rankValueEl = panel.querySelector('.info-rank-value');
      if (rankValueEl) rankValueEl.textContent = newRank > 0 ? String(newRank) : '';
    };

    /* --- Notes save/error feedback from host --- */
    window.__noteSaved = () => {
      showToast(t('reader.note.saved'));
    };
    window.__noteError = (message: string) => {
      showToast(message);
    };

    /* --- Highlights save/error feedback from host --- */
    window.__highlightSaved = () => {
      showToast(t('reader.highlight.saved'));
    };
    window.__highlightError = (message: string) => {
      showToast(message);
    };

    /* --- Bookmarks save/error feedback from host --- */
    window.__bookmarkSaved = () => {
      /* El toast de éxito ya se muestra al encolar; solo errores llegan aquí. */
    };
    window.__bookmarkError = (message: string) => {
      showToast(message);
      refreshBookmarkButton();
    };

    /* --- Go to chapter by index + position within it (for initial locator from host) --- */
    window.__goToChapter = async (idx: number, restoreRatio?: number, locatorJson?: string) => {
      if (!currentReaderDoc) return;
      await currentReaderDoc.goToChapter?.(idx);
      await renderChapter(currentReaderDoc, currentPreferences, restoreRatio);
      await syncLocator();

      const target = parseLocator(locatorJson);
      if (target) revealLocator(target);
    };

    /* --- Go to page (PDF/CBZ resume from host) --- */
    window.__goToPage = async (page: number, scrollY?: number | null) => {
      if (!currentReaderDoc) return;
      const goToPage = (currentReaderDoc as unknown as Record<string, unknown>).goToPage as
        ((i: number) => Promise<ReaderLocator>) | undefined;
      if (typeof goToPage !== 'function') return;
      await goToPage.call(currentReaderDoc, page - 1);
      await renderChapter(currentReaderDoc, currentPreferences);
      const scroll = document.getElementById('r-scroll');
      if (scroll && typeof scrollY === 'number' && Number.isFinite(scrollY)) {
        scroll.scrollTop = Math.min(
          Math.max(scrollY, 0),
          scroll.scrollHeight - scroll.clientHeight,
        );
      }
      await syncLocator();
    };

    /* --- Get current locator (for host progress sync) --- */
    window.__getCurrentLocator = (): string | undefined => {
      return currentLocator || undefined;
    };
  } catch (error) {
    console.error('[reader-entry] error al iniciar el lector:', error);
    setUIState({ type: 'error', message: openErrorMessage(error) });
  }
}

/* --- Overlay de error: reintentar / volver (fuera de main() para que
       funcionen también cuando main() falla) --- */
function setupErrorActions(): void {
  const retryBtn = document.getElementById('reader-error-retry');
  if (retryBtn) {
    retryBtn.onclick = () => {
      const init = (window as unknown as Record<string, unknown>).__initFromHost as
        ((data: HostInitData) => Promise<void>) | undefined;
      if (lastInitData && typeof init === 'function') {
        setUIState({ type: 'loading' });
        void init(lastInitData);
        return;
      }
      currentReaderDoc = null;
      void main();
    };
  }

  const backBtn = document.getElementById('reader-error-back');
  if (backBtn) {
    backBtn.onclick = () => {
      console.log(CLOSE_SENTINEL);
    };
  }
}

setupErrorActions();
main();
