import { describe, it, expect } from 'vitest';
import { InMemoryKeyValueStore, LocalRepository } from '@clio-reader/storage';
import type { LibraryRepository } from '@clio-reader/library';
import {
  buildDrainCleanupScript,
  buildDrainPostScript,
  buildUpdatesPushScript,
  isDrainPayload,
  processDrainPayload,
  toBookmarksView,
  toHighlightsView,
  toNotesView,
} from '../src/reader/drain';
import { createNote, createHighlight, createBookmark } from '@clio-reader/library';

function createTestRepository(): LibraryRepository {
  return new LocalRepository(new InMemoryKeyValueStore());
}

const bookId = 'book-1';

async function seedBook(repo: LibraryRepository): Promise<void> {
  await repo.upsertBook({
    id: bookId,
    uri: 'file:///tmp/book.epub',
    title: 'Libro de prueba',
    format: 'epub',
    addedAt: 1,
    status: 'available',
  });
}

describe('isDrainPayload', () => {
  it('acepta payloads con __clio drain', () => {
    expect(isDrainPayload({ __clio: 'drain', notes: [] })).toBe(true);
  });

  it('rechaza otros mensajes', () => {
    expect(isDrainPayload({ __clio: 'locator', value: null })).toBe(false);
    expect(isDrainPayload(null)).toBe(false);
    expect(isDrainPayload('drain')).toBe(false);
  });
});

describe('buildDrainPostScript', () => {
  it('incluye todas las colas y el tag drain', () => {
    const script = buildDrainPostScript();
    expect(script).toContain("__clio: 'drain'");
    expect(script).toContain('__pendingNoteDelete');
    expect(script).toContain('__pendingNotes');
    expect(script).toContain('__pendingNoteUpdates');
    expect(script).toContain('__pendingHighlightDeletes');
    expect(script).toContain('__pendingHighlights');
    expect(script).toContain('__pendingBookmarkDeletes');
    expect(script).toContain('__pendingBookmarks');
  });
});

describe('buildDrainCleanupScript', () => {
  it('filtra las claves procesadas y limpia el delete de notas', () => {
    const script = buildDrainCleanupScript({
      noteKeysProcessed: ['k1'],
      noteUpdateKeysProcessed: [],
      highlightKeysProcessed: [],
      bookmarkKeysProcessed: [],
      noteDeleteProcessed: 'note-9',
      highlightDeletesProcessed: [],
      bookmarkDeletesProcessed: [],
      savedNotes: 1,
      savedHighlights: 0,
      savedBookmarks: 0,
      errors: [],
    });
    expect(script).toContain('__pendingNoteDelete = null');
    expect(script).toContain('noteKeys.indexOf(n.key) === -1');
    expect(script).toContain('var noteKeys = ["k1"]');
    expect(script).toContain('__noteSaved');
  });

  it('propaga errores al reader', () => {
    const script = buildDrainCleanupScript({
      noteKeysProcessed: [],
      noteUpdateKeysProcessed: [],
      highlightKeysProcessed: [],
      bookmarkKeysProcessed: [],
      noteDeleteProcessed: null,
      highlightDeletesProcessed: [],
      bookmarkDeletesProcessed: [],
      savedNotes: 0,
      savedHighlights: 0,
      savedBookmarks: 0,
      errors: ['fallo grave'],
    });
    expect(script).toContain('__noteError');
    expect(script).toContain('fallo grave');
  });
});

describe('buildUpdatesPushScript', () => {
  it('empuja solo las vistas presentes', () => {
    const script = buildUpdatesPushScript({ bookmarks: [] });
    expect(script).toContain('__updateBookmarks');
    expect(script).not.toContain('__updateNotes');
    expect(script).not.toContain('__updateHighlights');
  });
});

describe('processDrainPayload', () => {
  it('crea una nota general del libro cuando el ítem trae scope book', async () => {
    const repo = createTestRepository();
    await seedBook(repo);

    const result = await processDrainPayload(
      {
        notes: [
          {
            key: 'g1',
            body: 'Sobre todo el libro',
            locator: JSON.stringify({ format: 'epub', href: 'c4.xhtml', positionOrder: 3 }),
            scope: 'book',
          },
        ],
      },
      repo,
      bookId,
    );

    expect(result.errors).toEqual([]);
    const [note] = await repo.listNotes(bookId);
    expect(note).toMatchObject({
      scope: 'book',
      body: 'Sobre todo el libro',
      locator: { format: 'epub', href: '', progression: 0 },
    });
    expect(toNotesView([note!])[0]?.scope).toBe('book');
  });

  it('crea notas desde la cola', async () => {
    const repo = createTestRepository();
    await seedBook(repo);

    const result = await processDrainPayload(
      {
        notes: [
          {
            key: 'k1',
            body: 'Una nota',
            locator: JSON.stringify({ format: 'epub', href: 'c1.xhtml', progression: 0.1 }),
          },
        ],
      },
      repo,
      bookId,
    );

    expect(result.savedNotes).toBe(1);
    expect(result.noteKeysProcessed).toEqual(['k1']);
    expect(result.errors).toEqual([]);

    const notes = await repo.listNotes(bookId);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.body).toBe('Una nota');
  });

  it('elimina la nota indicada en noteDelete', async () => {
    const repo = createTestRepository();
    await seedBook(repo);
    const note = await createNote(repo, {
      bookId,
      locator: { format: 'epub', href: 'c1.xhtml', progression: 0 },
      body: 'borrarme',
    });

    const result = await processDrainPayload({ noteDelete: note.id }, repo, bookId);
    expect(result.noteDeleteProcessed).toBe(note.id);
    expect(await repo.listNotes(bookId)).toHaveLength(0);
  });

  it('crea marcadores y reporta duplicados como error sin romper el drain', async () => {
    const repo = createTestRepository();
    await seedBook(repo);
    const locator = { format: 'epub' as const, href: 'c1.xhtml', progression: 0.2 };

    const first = await processDrainPayload(
      { bookmarks: [{ key: 'b1', locator: JSON.stringify(locator) }] },
      repo,
      bookId,
    );
    expect(first.savedBookmarks).toBe(1);

    const second = await processDrainPayload(
      { bookmarks: [{ key: 'b2', locator: JSON.stringify(locator) }] },
      repo,
      bookId,
    );
    expect(second.savedBookmarks).toBe(0);
    expect(second.errors.length).toBeGreaterThan(0);
    expect(second.bookmarkKeysProcessed).toEqual(['b2']);

    expect(await repo.listBookmarks(bookId)).toHaveLength(1);
  });

  it('elimina marcadores y resaltados encolados', async () => {
    const repo = createTestRepository();
    await seedBook(repo);
    const locator = { format: 'pdf' as const, page: 3 };
    const bm = await createBookmark(repo, { bookId, locator });
    const hl = await createHighlight(repo, {
      bookId,
      locatorStart: locator,
      locatorEnd: locator,
      color: '#facc15',
      style: 'highlight',
    });

    const result = await processDrainPayload(
      { bookmarkDeletes: [bm.id], highlightDeletes: [hl.id] },
      repo,
      bookId,
    );

    expect(result.bookmarkDeletesProcessed).toEqual([bm.id]);
    expect(result.highlightDeletesProcessed).toEqual([hl.id]);
    expect(await repo.listBookmarks(bookId)).toHaveLength(0);
    expect(await repo.listHighlights(bookId)).toHaveLength(0);
  });

  it('actualiza notas desde noteUpdates', async () => {
    const repo = createTestRepository();
    await seedBook(repo);
    const note = await createNote(repo, {
      bookId,
      locator: { format: 'md', href: '#intro', offset: 0, progression: 0 },
      body: 'original',
    });

    const result = await processDrainPayload(
      { noteUpdates: [{ key: 'u1', noteId: note.id, body: 'editada' }] },
      repo,
      bookId,
    );

    expect(result.savedNotes).toBe(1);
    const notes = await repo.listNotes(bookId);
    expect(notes[0]?.body).toBe('editada');
  });
});

describe('toNotesView / toHighlightsView / toBookmarksView', () => {
  it('serializa locators a JSON string', async () => {
    const repo = createTestRepository();
    await seedBook(repo);
    const locator = { format: 'epub' as const, href: 'c1.xhtml', progression: 0.5 };
    await createNote(repo, { bookId, locator, body: 'n', selectedText: 'cita' });
    await createHighlight(repo, {
      bookId,
      locatorStart: locator,
      locatorEnd: locator,
      color: '#4ade80',
      style: 'highlight',
      selectedText: 'resalte',
    });
    await createBookmark(repo, { bookId, locator, label: 'cap 1' });

    const notes = toNotesView(await repo.listNotes(bookId));
    expect(notes[0]?.locator).toBe(JSON.stringify(locator));
    expect(notes[0]?.selectedText).toBe('cita');

    const highlights = toHighlightsView(await repo.listHighlights(bookId));
    expect(highlights[0]?.locator).toBe(JSON.stringify(locator));
    expect(highlights[0]?.color).toBe('#4ade80');

    const bookmarks = toBookmarksView(await repo.listBookmarks(bookId));
    expect(bookmarks[0]?.locator).toBe(JSON.stringify(locator));
    expect(bookmarks[0]?.label).toBe('cap 1');
  });
});
