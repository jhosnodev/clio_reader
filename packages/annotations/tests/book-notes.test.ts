import { describe, expect, it } from 'vitest';

import type { Note } from '@clio-reader/domain';
import { InMemoryKeyValueStore, LocalRepository } from '@clio-reader/storage';

import { validateNoteForExport } from '../src/annotation-validator.js';
import {
  exportAnnotationsToMarkdown,
  importAnnotationsFromMarkdown,
} from '../src/annotation-markdown.js';
import { AnnotationValidationError } from '../src/errors.js';
import {
  createBookNoteManaged,
  createNoteManaged,
  listNotesManaged,
  updateNoteManaged,
} from '../src/note-manager.js';

const BOOK_ID = 'book-1';
const TS = 1_700_000_000_000;

async function repoWithBook(format: 'epub' | 'pdf' = 'epub'): Promise<LocalRepository> {
  const repo = new LocalRepository(new InMemoryKeyValueStore());
  await repo.upsertBook({
    id: BOOK_ID,
    uri: `/libros/libro.${format}`,
    title: 'Libro',
    format,
    addedAt: TS,
    status: 'available',
  });
  return repo;
}

function positional(id: string, positionOrder: number): Note {
  return {
    id,
    bookId: BOOK_ID,
    locator: { format: 'epub', href: `c${positionOrder}.xhtml`, positionOrder },
    selectedText: `cita ${id}`,
    body: `nota ${id}`,
    createdAt: TS,
    updatedAt: TS,
  };
}

function general(id: string, createdAt = TS): Note {
  return {
    id,
    bookId: BOOK_ID,
    locator: { format: 'epub', href: '', progression: 0 },
    scope: 'book',
    body: `general ${id}`,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('createBookNoteManaged', () => {
  it('stores a book-scoped note at the start of the book', async () => {
    const repo = await repoWithBook('pdf');
    const note = await createBookNoteManaged(repo, BOOK_ID, 'pdf', 'Sobre todo el libro');

    expect(note.scope).toBe('book');
    expect(note.locator).toEqual({ format: 'pdf', page: 1 });
    expect(note.selectedText).toBeUndefined();
    expect(await listNotesManaged(repo, BOOK_ID)).toEqual([note]);
  });

  it('allows several general notes for the same book', async () => {
    const repo = await repoWithBook();
    await createBookNoteManaged(repo, BOOK_ID, 'epub', 'Primera');
    await createBookNoteManaged(repo, BOOK_ID, 'epub', 'Segunda');
    expect(await listNotesManaged(repo, BOOK_ID)).toHaveLength(2);
  });

  it('rejects an empty body', async () => {
    const repo = await repoWithBook();
    await expect(createBookNoteManaged(repo, BOOK_ID, 'epub', '   ')).rejects.toThrow(
      AnnotationValidationError,
    );
  });

  it('rejects a general note that quotes selected text', async () => {
    const repo = await repoWithBook();
    await expect(
      createNoteManaged(repo, BOOK_ID, { format: 'epub', href: '' }, 'x', {
        scope: 'book',
        selectedText: 'cita',
      }),
    ).rejects.toThrow(AnnotationValidationError);
  });

  it('keeps the scope when the body is edited', async () => {
    const repo = await repoWithBook();
    const note = await createBookNoteManaged(repo, BOOK_ID, 'epub', 'Antes');
    const updated = await updateNoteManaged(repo, note.id, BOOK_ID, 'Después');
    expect(updated).toMatchObject({ scope: 'book', body: 'Después' });
  });

  it('keeps notes created without scope as positional', async () => {
    const repo = await repoWithBook();
    const note = await createNoteManaged(repo, BOOK_ID, { format: 'epub', href: 'c1' }, 'x');
    expect(note.scope).toBeUndefined();
  });
});

describe('validateNote scope', () => {
  it('accepts book and position and rejects anything else', () => {
    expect(validateNoteForExport(general('g1')).valid).toBe(true);
    expect(validateNoteForExport({ ...general('g1'), scope: 'position' }).valid).toBe(true);
    expect(validateNoteForExport({ ...general('g1'), scope: 'chapter' }).valid).toBe(false);
  });
});

describe('Markdown export of general notes', () => {
  const md = exportAnnotationsToMarkdown({
    bookId: BOOK_ID,
    bookmarks: [],
    highlights: [],
    notes: [positional('p1', 2), general('g2', TS + 10), general('g1', TS)],
    exportedAt: TS,
  });

  it('lists general notes first, oldest first, under their own heading', () => {
    const body = md.slice(md.indexOf('# '));
    expect(body.indexOf('## General notes')).toBeLessThan(body.indexOf('## Chapter 3'));
    expect(body.indexOf('general g1')).toBeLessThan(body.indexOf('general g2'));
    expect(body.indexOf('general g2')).toBeLessThan(body.indexOf('## Chapter 3'));
  });

  it('round-trips the scope through import', () => {
    const { data, result } = importAnnotationsFromMarkdown(md, BOOK_ID);
    const notes = (data as { notes: Note[] }).notes;
    expect(result.notesImported).toBe(3);
    expect(notes.filter((n) => n.scope === 'book').map((n) => n.id)).toEqual(['g1', 'g2']);
    expect(notes.find((n) => n.id === 'p1')?.scope).toBeUndefined();
  });

  it('does not count a general note without locator as unresolved', () => {
    const { locator: _locator, ...withoutLocator } = general('g1');
    const { result } = importAnnotationsFromMarkdown(
      `<!-- clio:note ${JSON.stringify(withoutLocator)} -->`,
      BOOK_ID,
    );
    expect(result.notesImported).toBe(1);
    expect(result.unresolved).toBe(0);
  });

  it('drops a quote attached to an imported general note', () => {
    const { data } = importAnnotationsFromMarkdown(
      `<!-- clio:note ${JSON.stringify({ ...general('g1'), selectedText: 'cita' })} -->`,
      BOOK_ID,
    );
    const [note] = (data as { notes: Note[] }).notes;
    expect(note?.scope).toBe('book');
    expect(note?.selectedText).toBeUndefined();
  });
});
