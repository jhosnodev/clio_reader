import { describe, it, expect } from 'vitest';
import type { Book, Bookmark, Highlight, Note } from '@clio-reader/domain';
import {
  buildAnnotationsMarkdown,
  importAnnotationsMarkdown,
  type AnnotationsTransferRepository,
} from '../src/library/annotations-transfer';

function createRepo(): AnnotationsTransferRepository & {
  notes: Note[];
  bookmarks: Bookmark[];
  highlights: Highlight[];
} {
  const notes: Note[] = [];
  const bookmarks: Bookmark[] = [];
  const highlights: Highlight[] = [];
  return {
    notes,
    bookmarks,
    highlights,
    async listNotes() {
      return notes;
    },
    async saveNote(note) {
      notes.push(note);
    },
    async listBookmarks() {
      return bookmarks;
    },
    async saveBookmark(bookmark) {
      bookmarks.push(bookmark);
    },
    async listHighlights() {
      return highlights;
    },
    async saveHighlight(highlight) {
      highlights.push(highlight);
    },
  };
}

const book: Book = {
  id: 'book-1',
  uri: 'file:///libro.epub',
  title: 'El retrato de Dorian Gray',
  format: 'epub',
  addedAt: 1,
  status: 'available',
};

const note: Note = {
  id: 'note-1',
  bookId: 'book-1',
  locator: { format: 'epub', href: 'text/c1.xhtml', cfi: 'epubcfi(/6/2!/4/2/1:0)' },
  selectedText: 'La juventud es la única cosa que vale la pena tener.',
  body: 'Idea central del capítulo 1',
  createdAt: 10,
  updatedAt: 10,
};

const highlight: Highlight = {
  id: 'hl-1',
  bookId: 'book-1',
  locatorStart: { format: 'epub', href: 'text/c1.xhtml', cfi: 'epubcfi(/6/2!/4/2/1:0)' },
  locatorEnd: { format: 'epub', href: 'text/c1.xhtml', cfi: 'epubcfi(/6/2!/4/2/1:48)' },
  selectedText: 'La juventud es la única cosa que vale la pena tener.',
  color: '#facc15',
  style: 'highlight',
  createdAt: 11,
  updatedAt: 11,
};

describe('annotations-transfer', () => {
  it('round-trips notes and highlights through markdown', async () => {
    const source = createRepo();
    source.notes.push(note);
    source.highlights.push(highlight);

    const markdown = await buildAnnotationsMarkdown(source, book);
    expect(markdown).toContain('clio: annotations');
    expect(markdown).toContain('El retrato de Dorian Gray');

    const target = createRepo();
    const outcome = await importAnnotationsMarkdown(target, [book], book.id, markdown);

    expect(outcome).toMatchObject({ status: 'ok', total: 2 });
    expect(target.notes.map((n) => n.id)).toEqual(['note-1']);
    expect(target.highlights.map((h) => h.id)).toEqual(['hl-1']);
    expect(target.notes[0]?.bookId).toBe('book-1');
  });

  it('reports empty when re-importing the same file', async () => {
    const repo = createRepo();
    repo.notes.push(note);
    const markdown = await buildAnnotationsMarkdown(repo, book);

    const outcome = await importAnnotationsMarkdown(repo, [book], book.id, markdown);
    expect(outcome).toMatchObject({ status: 'empty' });
  });

  it('rejects files without Clio blocks', async () => {
    const repo = createRepo();
    const outcome = await importAnnotationsMarkdown(repo, [book], book.id, '# hola\n\nplain text');
    expect(outcome).toEqual({ status: 'invalid' });
  });

  it('falls back to the selected book when the file belongs to another book', async () => {
    const other: Book = { ...book, id: 'book-2', title: 'Otro libro' };
    const source = createRepo();
    source.notes.push(note);
    const markdown = await buildAnnotationsMarkdown(source, other);

    const target = createRepo();
    const outcome = await importAnnotationsMarkdown(target, [book], book.id, markdown);

    expect(outcome).toMatchObject({ status: 'wrongBook', total: 1, targetTitle: book.title });
    expect(target.notes[0]?.bookId).toBe('book-1');
  });
});
