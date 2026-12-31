import type { Bookmark, Highlight, Note, ReaderLocator } from '@clio-reader/domain';

import {
  validateBookmarkForExport,
  validateHighlightForExport,
  validateNoteForExport,
} from './annotation-validator.js';

/** Textos legibles del Markdown exportado; la app los aporta traducidos. */
export interface AnnotationMarkdownLabels {
  readonly heading: (bookTitle: string) => string;
  readonly general: string;
  readonly chapter: (number: number) => string;
  readonly page: (number: number) => string;
  readonly unplaced: string;
  readonly highlight: string;
  readonly note: string;
  readonly bookmark: string;
}

export const DEFAULT_ANNOTATION_MARKDOWN_LABELS: AnnotationMarkdownLabels = {
  heading: (bookTitle) => `Notes and highlights — ${bookTitle}`,
  general: 'General notes',
  chapter: (number) => `Chapter ${number}`,
  page: (number) => `Page ${number}`,
  unplaced: 'No location',
  highlight: 'Highlight',
  note: 'Note',
  bookmark: 'Bookmark',
};

export interface AnnotationMarkdownExportOptions {
  readonly bookTitle?: string;
  readonly bookFormat?: string;
  readonly fileHash?: string;
  readonly labels?: AnnotationMarkdownLabels;
}

export interface AnnotationMarkdownImportResult {
  readonly bookmarksImported: number;
  readonly notesImported: number;
  readonly highlightsImported: number;
  readonly skipped: number;
  readonly unresolved: number;
}

export interface AnnotationMarkdownMeta {
  readonly version: number | null;
  readonly bookId: string | null;
  readonly bookTitle: string | null;
  readonly bookFormat: string | null;
  readonly fileHash: string | null;
}

export function readAnnotationMarkdownMeta(md: string): AnnotationMarkdownMeta {
  const norm = stripBom(md).replace(/\r\n/g, '\n');
  if (!norm.startsWith('---\n')) {
    return { version: null, bookId: null, bookTitle: null, bookFormat: null, fileHash: null };
  }
  const end = norm.indexOf('\n---', 4);
  if (end === -1) {
    return { version: null, bookId: null, bookTitle: null, bookFormat: null, fileHash: null };
  }
  const frontmatter = norm.slice(4, end);
  const map = new Map<string, string>();
  for (const line of frontmatter.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    const value =
      raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2
        ? raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
        : raw;
    map.set(key, value);
  }
  const versionRaw = map.get('version');
  const parsedVersion = versionRaw ? Number.parseInt(versionRaw, 10) : Number.NaN;
  return {
    version: Number.isNaN(parsedVersion) ? null : parsedVersion,
    // `clio-*`: propiedades de las notas que crea el plugin de Obsidian.
    bookId: map.get('bookId') ?? map.get('clio-book-id') ?? null,
    bookTitle: map.get('bookTitle') ?? map.get('clio-title') ?? null,
    bookFormat: map.get('format') ?? null,
    fileHash: map.get('fileHash') ?? null,
  };
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatDateIso(ts: number): string {
  return new Date(ts).toISOString();
}

function safeJson(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/** Evita que texto del usuario en la parte legible abra un comentario HTML. */
function neutralizeComments(text: string): string {
  return text.replace(/<!--/g, '<\\!--');
}

function normalizeSelectedText(text?: string): string {
  if (!text) return '';
  return neutralizeComments(text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
}

function quoteSelectedText(text: string): string {
  return normalizeSelectedText(text)
    .trim()
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');
}

function indentContinuation(text: string): string {
  return normalizeSelectedText(text).trim().split('\n').join('\n  ');
}

type ClioBlockType = 'highlight' | 'note' | 'bookmark';

const CLIO_BLOCK_TYPES: readonly string[] = ['highlight', 'note', 'bookmark'];
const CLIO_BLOCK = /<!--\s*clio:([a-z]+)\s+((?:(?!<!--)[\s\S])*?)-->/gi;
const CLIO_BLOCK_OPENING = /<!--\s*clio:(highlight|note|bookmark)\b/gi;

/**
 * Bloques `<!-- clio:tipo {json} -->` completos. Un comentario termina en el
 * primer `-->` (el JSON exportado escapa `<` y `>`), así un bloque dañado no
 * arrastra al siguiente. `unclosed` cuenta los que se abren sin cerrarse.
 */
function extractClioBlocks(md: string): {
  readonly blocks: ReadonlyArray<{ readonly type: ClioBlockType; readonly json: string }>;
  readonly unclosed: number;
} {
  const blocks: Array<{ type: ClioBlockType; json: string }> = [];
  let closedKnown = 0;
  for (const match of md.matchAll(CLIO_BLOCK)) {
    const type = (match[1] ?? '').toLowerCase();
    if (!CLIO_BLOCK_TYPES.includes(type)) continue;
    closedKnown++;
    blocks.push({ type: type as ClioBlockType, json: (match[2] ?? '').trim() });
  }
  const opened = [...md.matchAll(CLIO_BLOCK_OPENING)].length;
  return { blocks, unclosed: Math.max(0, opened - closedKnown) };
}

function isPlainObject(obj: unknown): obj is Record<string, unknown> {
  return typeof obj === 'object' && obj !== null && !Array.isArray(obj);
}

function asReaderLocator(obj: unknown): ReaderLocator | null {
  if (!isPlainObject(obj)) return null;
  if (typeof obj.format !== 'string') return null;
  return obj as unknown as ReaderLocator;
}

export function exportAnnotationsToMarkdown(
  data: {
    readonly bookId: string;
    readonly bookmarks: readonly Bookmark[];
    readonly notes: readonly Note[];
    readonly highlights: readonly Highlight[];
    readonly exportedAt: number;
  },
  options?: AnnotationMarkdownExportOptions,
): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push('clio: annotations');
  lines.push('version: 1');
  lines.push(`bookId: ${data.bookId}`);
  if (options?.bookTitle) {
    lines.push(`bookTitle: "${escapeYamlString(options.bookTitle)}"`);
  }
  if (options?.bookFormat) {
    lines.push(`format: ${options.bookFormat}`);
  }
  if (options?.fileHash) {
    lines.push(`fileHash: "${escapeYamlString(options.fileHash)}"`);
  }
  lines.push(`exportedAt: ${formatDateIso(data.exportedAt)}`);
  lines.push('---');
  lines.push('');

  const labels = options?.labels ?? DEFAULT_ANNOTATION_MARKDOWN_LABELS;
  const title = options?.bookTitle ? options.bookTitle : data.bookId;
  lines.push(`# ${labels.heading(title)}`);
  lines.push('');

  const allItems: Entry[] = [
    ...data.highlights.map((h) => ({
      type: 'highlight' as const,
      createdAt: h.createdAt,
      item: h,
    })),
    ...data.notes.map((n) => ({ type: 'note' as const, createdAt: n.createdAt, item: n })),
    ...data.bookmarks.map((b) => ({ type: 'bookmark' as const, createdAt: b.createdAt, item: b })),
  ].sort(compareEntries);

  let currentSection: string | null = null;
  for (const entry of allItems) {
    const section = isGeneralEntry(entry)
      ? labels.general
      : sectionHeading(extractLocatorForItem(entry), labels);
    if (section !== currentSection) {
      lines.push(`## ${section}`);
      lines.push('');
      currentSection = section;
    }
    const selected = getSelectedText(entry);
    if (selected?.trim()) {
      lines.push(quoteSelectedText(selected));
      lines.push('');
    }
    if (entry.type === 'highlight') {
      const h = entry.item as Highlight;
      lines.push(`- **${labels.highlight}** — \`${h.color}\`, \`${h.style}\``);
      lines.push(`  <!-- clio:highlight ${safeJson(toHighlightJson(h))} -->`);
      lines.push('');
    } else if (entry.type === 'note') {
      const n = entry.item as Note;
      lines.push(
        n.body.trim()
          ? `- **${labels.note}** — ${indentContinuation(n.body)}`
          : `- **${labels.note}**`,
      );
      lines.push(`  <!-- clio:note ${safeJson(toNoteJson(n))} -->`);
      lines.push('');
    } else if (entry.type === 'bookmark') {
      const b = entry.item as Bookmark;
      const label = b.label?.trim() ? ` — ${indentContinuation(b.label)}` : '';
      lines.push(`- **${labels.bookmark}**${label}`);
      lines.push(`  <!-- clio:bookmark ${safeJson(toBookmarkJson(b))} -->`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function importAnnotationsFromMarkdown(
  md: string,
  bookId: string,
): { data: unknown; result: AnnotationMarkdownImportResult; meta: AnnotationMarkdownMeta } {
  const { blocks, unclosed } = extractClioBlocks(stripBom(md));
  const meta = readAnnotationMarkdownMeta(md);
  let skipped = unclosed;
  let unresolved = 0;

  const bookmarks: Bookmark[] = [];
  const notes: Note[] = [];
  const highlights: Highlight[] = [];

  // El libro destino es autoritativo: cada anotación se remapea a `bookId`
  // para permitir importar un archivo de otro libro (fallback por desajuste).
  for (const b of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(b.json);
    } catch {
      skipped++;
      continue;
    }
    if (!isPlainObject(parsed)) {
      skipped++;
      continue;
    }
    const located = asReaderLocator(b.type === 'highlight' ? parsed.locatorStart : parsed.locator);
    let accepted: boolean;
    if (b.type === 'highlight') {
      const h = normalizeHighlight(parsed, bookId);
      accepted = validateHighlightForExport(h).valid;
      if (accepted) highlights.push(h as Highlight);
    } else if (b.type === 'note') {
      const n = normalizeNote(parsed, bookId);
      accepted = validateNoteForExport(n).valid;
      if (accepted) notes.push(n as Note);
    } else {
      const bm = normalizeBookmark(parsed, bookId);
      accepted = validateBookmarkForExport(bm).valid;
      if (accepted) bookmarks.push(bm as Bookmark);
    }
    if (!accepted) skipped++;
    else if (!located && parsed.scope !== 'book') unresolved++;
  }

  const result: AnnotationMarkdownImportResult = {
    bookmarksImported: bookmarks.length,
    notesImported: notes.length,
    highlightsImported: highlights.length,
    skipped,
    unresolved,
  };

  return {
    data: {
      version: 1,
      bookId,
      bookmarks,
      notes,
      highlights,
      exportedAt: Date.now(),
    },
    result,
    meta,
  };
}

type Entry = {
  type: 'highlight' | 'note' | 'bookmark';
  createdAt: number;
  item: Highlight | Note | Bookmark;
};
function getSelectedText(entry: Entry): string | undefined {
  if (entry.type === 'highlight') return (entry.item as Highlight).selectedText;
  if (entry.type === 'note') return (entry.item as Note).selectedText;
  return undefined;
}

function extractLocatorForItem(entry: Entry): ReaderLocator {
  if (entry.type === 'highlight') return (entry.item as Highlight).locatorStart;
  return (entry.item as Bookmark | Note).locator;
}

/** Capítulo (EPUB/MD, 0-based) o página (PDF/CBZ) del locator; -1 si no tiene. */
function sectionIndex(locator: ReaderLocator): number {
  if (locator.format === 'pdf' || locator.format === 'cbz') {
    return typeof locator.page === 'number' ? locator.page : -1;
  }
  return typeof locator.positionOrder === 'number' ? locator.positionOrder : -1;
}

function sectionHeading(locator: ReaderLocator, labels: AnnotationMarkdownLabels): string {
  const index = sectionIndex(locator);
  if (index < 0) return labels.unplaced;
  if (locator.format === 'pdf' || locator.format === 'cbz') return labels.page(index);
  return labels.chapter(index + 1);
}

function withinSectionKey(locator: ReaderLocator): number {
  if (locator.format === 'pdf' || locator.format === 'cbz') return locator.scrollY ?? 0;
  if (locator.anchor) return locator.anchor.start;
  return typeof locator.scrollRatio === 'number' ? locator.scrollRatio : 0;
}

function isGeneralEntry(entry: Entry): boolean {
  return entry.type === 'note' && (entry.item as Note).scope === 'book';
}

function compareEntries(a: Entry, b: Entry): number {
  const ga = isGeneralEntry(a);
  if (ga !== isGeneralEntry(b)) return ga ? -1 : 1;
  if (ga) return a.createdAt - b.createdAt;
  const la = extractLocatorForItem(a);
  const lb = extractLocatorForItem(b);
  const sa = sectionIndex(la);
  const sb = sectionIndex(lb);
  if (sa !== sb) {
    if (sa < 0) return 1;
    if (sb < 0) return -1;
    return sa - sb;
  }
  const wa = withinSectionKey(la);
  const wb = withinSectionKey(lb);
  if (wa !== wb) return wa - wb;
  return a.createdAt - b.createdAt;
}

function toHighlightJson(h: Highlight): unknown {
  return {
    id: h.id,
    bookId: h.bookId,
    locatorStart: h.locatorStart,
    ...(h.locatorEnd ? { locatorEnd: h.locatorEnd } : {}),
    ...(h.selectedText !== undefined ? { selectedText: h.selectedText } : {}),
    color: h.color,
    style: h.style,
    ...(h.note !== undefined ? { note: h.note } : {}),
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}

function toNoteJson(n: Note): unknown {
  return {
    id: n.id,
    bookId: n.bookId,
    locator: n.locator,
    ...(n.selectedText !== undefined ? { selectedText: n.selectedText } : {}),
    body: n.body,
    ...(n.scope === 'book' ? { scope: 'book' } : {}),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

function toBookmarkJson(b: Bookmark): unknown {
  return {
    id: b.id,
    bookId: b.bookId,
    locator: b.locator,
    ...(b.label !== undefined ? { label: b.label } : {}),
    createdAt: b.createdAt,
    ...(b.updatedAt !== undefined ? { updatedAt: b.updatedAt } : {}),
  };
}

function normalizeHighlight(obj: Record<string, unknown>, bookId: string): Partial<Highlight> {
  const out: Record<string, unknown> = {
    id:
      typeof obj.id === 'string'
        ? obj.id
        : `hl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    bookId,
    locatorStart: asReaderLocator(obj.locatorStart) ?? { format: 'epub', href: '#' },
    color: typeof obj.color === 'string' ? obj.color : '#facc15',
    style: obj.style === 'underline' ? 'underline' : 'highlight',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };
  const le = asReaderLocator(obj.locatorEnd);
  if (le) out.locatorEnd = le;
  if (typeof obj.selectedText === 'string') out.selectedText = obj.selectedText;
  if (typeof obj.note === 'string') out.note = obj.note;
  return out;
}

function normalizeNote(obj: Record<string, unknown>, bookId: string): Partial<Note> {
  const out: Record<string, unknown> = {
    id:
      typeof obj.id === 'string'
        ? obj.id
        : `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    bookId,
    locator: asReaderLocator(obj.locator) ?? { format: 'epub', href: '#' },
    body: typeof obj.body === 'string' ? obj.body : '',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };
  if (obj.scope === 'book') {
    out.scope = 'book';
  } else if (typeof obj.selectedText === 'string') {
    out.selectedText = obj.selectedText;
  }
  return out;
}

function normalizeBookmark(obj: Record<string, unknown>, bookId: string): Partial<Bookmark> {
  const out: Record<string, unknown> = {
    id:
      typeof obj.id === 'string'
        ? obj.id
        : `bm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    bookId,
    locator: asReaderLocator(obj.locator) ?? { format: 'epub', href: '#' },
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
  };
  if (typeof obj.updatedAt === 'number') out.updatedAt = obj.updatedAt;
  if (typeof obj.label === 'string') out.label = obj.label;
  return out;
}
