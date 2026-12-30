import { describe, expect, it } from 'vitest';

import type { Bookmark, Highlight, Note } from '@clio-reader/domain';

import { AnnotationValidationError } from '../src/errors.js';
import { exportAnnotations, importAnnotations } from '../src/annotation-export.js';
import {
  exportAnnotationsToMarkdown,
  importAnnotationsFromMarkdown,
  readAnnotationMarkdownMeta,
} from '../src/annotation-markdown.js';
import {
  importAnnotationsMarkdownFile,
  type AnnotationsImportRepository,
} from '../src/annotation-markdown-import.js';

const TS = 1_700_000_000_000;
const BOOK_ID = 'book-1';

type MemoryRepo = AnnotationsImportRepository & {
  readonly bookmarks: Bookmark[];
  readonly notes: Note[];
  readonly highlights: Highlight[];
};

function memoryRepo(overrides: Partial<AnnotationsImportRepository> = {}): MemoryRepo {
  const bookmarks: Bookmark[] = [];
  const notes: Note[] = [];
  const highlights: Highlight[] = [];
  const upsert = <T extends { id: string }>(list: T[], item: T) => {
    const index = list.findIndex((x) => x.id === item.id);
    if (index === -1) list.push(item);
    else list[index] = item;
  };
  return {
    bookmarks,
    notes,
    highlights,
    listBookmarks: async (bookId) => bookmarks.filter((b) => b.bookId === bookId),
    saveBookmark: async (b) => upsert(bookmarks, b),
    listNotes: async (bookId) => notes.filter((n) => n.bookId === bookId),
    saveNote: async (n) => upsert(notes, n),
    listHighlights: async (bookId) => highlights.filter((h) => h.bookId === bookId),
    saveHighlight: async (h) => upsert(highlights, h),
    ...overrides,
  };
}

function note(id: string, extra: Partial<Note> = {}): Note {
  return {
    id,
    bookId: BOOK_ID,
    locator: { format: 'epub', href: 'c1.xhtml', positionOrder: 0, anchor: { start: 0, end: 4 } },
    selectedText: 'cita',
    body: `nota ${id}`,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  };
}

function bookmark(id: string): Bookmark {
  return { id, bookId: BOOK_ID, locator: { format: 'epub', href: 'c2.xhtml' }, createdAt: TS };
}

function highlight(id: string, extra: Partial<Highlight> = {}): Highlight {
  return {
    id,
    bookId: BOOK_ID,
    locatorStart: { format: 'epub', href: 'c1.xhtml' },
    locatorEnd: { format: 'epub', href: 'c1.xhtml' },
    selectedText: 'resaltado',
    color: '#facc15',
    style: 'highlight',
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  };
}

function payload(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { version: 1, bookId: BOOK_ID, bookmarks: [], notes: [], highlights: [], ...extra };
}

function markdownFor(
  items: { notes?: Note[]; bookmarks?: Bookmark[]; highlights?: Highlight[] },
  bookId = BOOK_ID,
): string {
  return exportAnnotationsToMarkdown(
    {
      bookId,
      bookmarks: items.bookmarks ?? [],
      notes: items.notes ?? [],
      highlights: items.highlights ?? [],
      exportedAt: TS,
    },
    { bookTitle: 'Libro', bookFormat: 'epub' },
  );
}

const noteBlock = (json: string) => `- **Note**\n  <!-- clio:note ${json} -->\n`;

const books = [
  { id: BOOK_ID, title: 'Libro' },
  { id: 'book-2', title: 'Otro libro', fileHash: 'sha256:abc' },
];

describe('importAnnotations rejects malformed payloads', () => {
  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'texto'],
    ['a number', 42],
  ])('rejects %s', async (_label, data) => {
    await expect(importAnnotations(memoryRepo(), BOOK_ID, data)).rejects.toThrow(
      AnnotationValidationError,
    );
  });

  it.each([
    ['a missing version', { version: undefined }],
    ['a future version', { version: 2 }],
    ['an empty bookId', { bookId: '   ' }],
    ['a missing highlights array', { highlights: undefined }],
    ['notes that are not an array', { notes: {} }],
  ])('rejects %s', async (_label, extra) => {
    await expect(importAnnotations(memoryRepo(), BOOK_ID, payload(extra))).rejects.toThrow(
      AnnotationValidationError,
    );
  });

  it('names the index and field of the invalid item', async () => {
    const data = payload({ notes: [note('n1'), { ...note('n2'), body: '' }] });
    await expect(importAnnotations(memoryRepo(), BOOK_ID, data)).rejects.toThrow(
      /Invalid note at index 1: body/,
    );
  });

  it('rejects a highlight whose color is not in the palette', async () => {
    const data = payload({ highlights: [highlight('h1', { color: 'red' })] });
    await expect(importAnnotations(memoryRepo(), BOOK_ID, data)).rejects.toThrow(
      /Invalid highlight at index 0: color/,
    );
  });

  it('rejects a locator with an unknown format', async () => {
    const data = payload({
      bookmarks: [{ ...bookmark('b1'), locator: { format: 'docx', href: 'x' } }],
    });
    await expect(importAnnotations(memoryRepo(), BOOK_ID, data)).rejects.toThrow(
      /Invalid bookmark at index 0/,
    );
  });

  it('saves nothing when any item is invalid', async () => {
    const repo = memoryRepo();
    const data = payload({
      bookmarks: [bookmark('b1')],
      notes: [note('n1')],
      highlights: [highlight('h1', { style: 'strike' as Highlight['style'] })],
    });

    await expect(importAnnotations(repo, BOOK_ID, data)).rejects.toThrow();
    expect(repo.bookmarks).toHaveLength(0);
    expect(repo.notes).toHaveLength(0);
    expect(repo.highlights).toHaveLength(0);
  });

  it('counts an id repeated inside the same file once', async () => {
    const repo = memoryRepo();
    const result = await importAnnotations(
      repo,
      BOOK_ID,
      payload({ notes: [note('n1'), note('n1', { body: 'otra' })] }),
    );
    expect(result.notesImported).toBe(1);
    expect(repo.notes).toHaveLength(1);
  });
});

describe('importAnnotations propagates repository failures', () => {
  it('rejects with the storage error when listing fails', async () => {
    const failure = new Error('disk unavailable');
    const repo = memoryRepo({
      listNotes: async () => {
        throw failure;
      },
    });
    await expect(importAnnotations(repo, BOOK_ID, payload({ notes: [note('n1')] }))).rejects.toBe(
      failure,
    );
  });

  it('rejects with the storage error when saving fails', async () => {
    const failure = new Error('SQLITE_FULL');
    const repo = memoryRepo({
      saveNote: async () => {
        throw failure;
      },
    });
    await expect(importAnnotations(repo, BOOK_ID, payload({ notes: [note('n1')] }))).rejects.toBe(
      failure,
    );
  });
});

describe('exportAnnotations propagates repository failures', () => {
  it('rejects when a list call fails', async () => {
    const repo = memoryRepo({
      listHighlights: async () => {
        throw new Error('locked');
      },
    });
    await expect(exportAnnotations(repo, BOOK_ID)).rejects.toThrow('locked');
  });
});

describe('importAnnotationsFromMarkdown tolerates damaged blocks', () => {
  it('skips a block with broken JSON and keeps the valid ones', () => {
    const md = markdownFor({ notes: [note('n1')] }) + '\n' + noteBlock('{"id":"n2", body:}');
    const { data, result } = importAnnotationsFromMarkdown(md, BOOK_ID);
    expect(result.notesImported).toBe(1);
    expect(result.skipped).toBe(1);
    expect((data as { notes: Note[] }).notes.map((n) => n.id)).toEqual(['n1']);
  });

  it('skips blocks whose content fails domain validation', () => {
    const md = [
      noteBlock(JSON.stringify({ ...note('empty'), body: '   ' })),
      `  <!-- clio:highlight ${JSON.stringify(highlight('bad', { color: '#000000' }))} -->`,
    ].join('\n');
    const { result } = importAnnotationsFromMarkdown(md, BOOK_ID);
    expect(result.notesImported).toBe(0);
    expect(result.highlightsImported).toBe(0);
    expect(result.skipped).toBe(2);
  });

  it('counts a block cut off before its closing --> as skipped', () => {
    const full = markdownFor({ notes: [note('n1'), note('n2', { locator: note('x').locator })] });
    const truncated = full.slice(0, full.lastIndexOf('-->'));
    const { result } = importAnnotationsFromMarkdown(truncated, BOOK_ID);
    expect(result.notesImported).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it('ignores unknown clio block types', () => {
    const md = '<!-- clio:sticker {"id":"s1"} -->\n' + markdownFor({ notes: [note('n1')] });
    const { result } = importAnnotationsFromMarkdown(md, BOOK_ID);
    expect(result.notesImported).toBe(1);
    expect(result.skipped).toBe(0);
  });

  it('marks a block without a locator as unresolved', () => {
    const { locator: _locator, ...withoutLocator } = note('n1');
    const { result } = importAnnotationsFromMarkdown(
      noteBlock(JSON.stringify(withoutLocator)),
      BOOK_ID,
    );
    expect(result.notesImported).toBe(1);
    expect(result.unresolved).toBe(1);
  });

  it('reads files saved with Windows line endings', () => {
    const md = markdownFor({ notes: [note('n1')], bookmarks: [bookmark('b1')] }).replace(
      /\n/g,
      '\r\n',
    );
    const { result, meta } = importAnnotationsFromMarkdown(md, BOOK_ID);
    expect(meta.bookId).toBe(BOOK_ID);
    expect(result.notesImported).toBe(1);
    expect(result.bookmarksImported).toBe(1);
  });

  it('reads the frontmatter of a file that starts with a BOM', () => {
    const meta = readAnnotationMarkdownMeta('﻿' + markdownFor({ notes: [note('n1')] }));
    expect(meta.version).toBe(1);
    expect(meta.bookId).toBe(BOOK_ID);
  });

  it('returns null metadata when the frontmatter is never closed', () => {
    const meta = readAnnotationMarkdownMeta('---\nclio: annotations\nversion: 1\n# Sin cierre');
    expect(meta).toEqual({
      version: null,
      bookId: null,
      bookTitle: null,
      bookFormat: null,
      fileHash: null,
    });
  });
});

describe('Markdown export keeps user text from breaking the file', () => {
  it('round-trips text containing comment markers and Markdown syntax', () => {
    const tricky = note('n1', {
      selectedText: 'a --> b <!-- c\n---\n```js\n# título',
      body: 'fin --> } <!-- clio:note {"id":"x"} -->',
    });
    const { data, result } = importAnnotationsFromMarkdown(
      markdownFor({ notes: [tricky] }),
      BOOK_ID,
    );
    expect(result.notesImported).toBe(1);
    expect(result.skipped).toBe(0);
    const [restored] = (data as { notes: Note[] }).notes;
    expect(restored?.selectedText).toBe(tricky.selectedText);
    expect(restored?.body).toBe(tricky.body);
  });

  it('does not import a clio block quoted inside the selected text', () => {
    const injected = `<!-- clio:note ${JSON.stringify(note('fake'))} -->`;
    const md = markdownFor({ notes: [note('n1', { selectedText: injected })] });
    const { data } = importAnnotationsFromMarkdown(md, BOOK_ID);
    expect((data as { notes: Note[] }).notes.map((n) => n.id)).toEqual(['n1']);
  });

  it.each(['Comillas "dobles"', 'Barra \\ invertida', 'Final con \\', 'Ambos \\"'])(
    'round-trips the book title %s through the frontmatter',
    (bookTitle) => {
      const md = exportAnnotationsToMarkdown(
        { bookId: BOOK_ID, bookmarks: [], notes: [], highlights: [], exportedAt: TS },
        { bookTitle },
      );
      expect(readAnnotationMarkdownMeta(md).bookTitle).toBe(bookTitle);
    },
  );
});

describe('importAnnotationsMarkdownFile outcomes', () => {
  it.each([
    ['an empty file', ''],
    ['plain Markdown', '# Mis apuntes\n\nNada de Clio aquí.'],
    ['a JSON export', JSON.stringify(payload())],
  ])('reports %s as invalid and saves nothing', async (_label, content) => {
    const repo = memoryRepo();
    expect(await importAnnotationsMarkdownFile(repo, books, BOOK_ID, content)).toEqual({
      status: 'invalid',
    });
    expect(repo.notes).toHaveLength(0);
  });

  it('reports empty when re-importing a file already imported', async () => {
    const repo = memoryRepo();
    const md = markdownFor({ notes: [note('n1')], bookmarks: [bookmark('b1')] });
    await importAnnotationsMarkdownFile(repo, books, BOOK_ID, md);

    const again = await importAnnotationsMarkdownFile(repo, books, BOOK_ID, md);
    expect(again).toMatchObject({ status: 'empty', targetBookId: BOOK_ID });
  });

  it('reports empty with the skipped count when every block is damaged', async () => {
    const md = markdownFor({}) + noteBlock('{roto') + noteBlock('{"body":""}');
    expect(await importAnnotationsMarkdownFile(memoryRepo(), books, BOOK_ID, md)).toEqual({
      status: 'empty',
      targetBookId: BOOK_ID,
      skipped: 2,
    });
  });

  it('imports the valid blocks and reports how many were skipped', async () => {
    const md = markdownFor({ notes: [note('n1')] }) + noteBlock('{roto');
    expect(await importAnnotationsMarkdownFile(memoryRepo(), books, BOOK_ID, md)).toMatchObject({
      status: 'ok',
      total: 1,
      skipped: 1,
    });
  });

  it('imports into the selected book with a warning when the file is from an unknown book', async () => {
    const repo = memoryRepo();
    const md = markdownFor({ notes: [note('n1', { bookId: 'ghost' })] }, 'ghost');
    const outcome = await importAnnotationsMarkdownFile(repo, books, BOOK_ID, md);
    expect(outcome).toMatchObject({ status: 'wrongBook', targetBookId: BOOK_ID, total: 1 });
    expect(repo.notes[0]?.bookId).toBe(BOOK_ID);
  });

  it('imports into the book named in the file when it is in the library', async () => {
    const md = markdownFor({ notes: [note('n1', { bookId: 'book-2' })] }, 'book-2');
    expect(await importAnnotationsMarkdownFile(memoryRepo(), books, BOOK_ID, md)).toMatchObject({
      status: 'otherBook',
      targetBookId: 'book-2',
      targetTitle: 'Otro libro',
    });
  });

  it('matches the book by fileHash when the bookId is unknown', async () => {
    const md = exportAnnotationsToMarkdown(
      { bookId: 'old-id', bookmarks: [bookmark('b1')], notes: [], highlights: [], exportedAt: TS },
      { fileHash: 'sha256:abc' },
    );
    expect(await importAnnotationsMarkdownFile(memoryRepo(), books, BOOK_ID, md)).toMatchObject({
      status: 'otherBook',
      targetBookId: 'book-2',
    });
  });

  it('rejects with the storage error so the app can show "import failed"', async () => {
    const repo = memoryRepo({
      saveNote: async () => {
        throw new Error('SQLITE_READONLY');
      },
    });
    await expect(
      importAnnotationsMarkdownFile(repo, books, BOOK_ID, markdownFor({ notes: [note('n1')] })),
    ).rejects.toThrow('SQLITE_READONLY');
  });
});
