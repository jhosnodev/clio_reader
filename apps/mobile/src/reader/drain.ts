import {
  createBookmarkManaged,
  createHighlightManaged,
  createBookNoteManaged,
  createNoteManaged,
  removeBookmarkManaged,
  removeHighlightManaged,
  removeNoteManaged,
  updateNoteManaged,
  listBookmarksManaged,
  listHighlightsManaged,
  listNotesManaged,
} from '@clio-reader/annotations';
import type { ReaderLocator } from '@clio-reader/domain';
import type { LibraryRepository } from '@clio-reader/library';

export interface DrainNoteItem {
  readonly key: string;
  readonly body: string;
  readonly locator: string;
  readonly selectedText?: string;
  readonly scope?: 'book';
}

export interface DrainNoteUpdateItem {
  readonly key: string;
  readonly noteId: string;
  readonly body: string;
}

export interface DrainHighlightItem {
  readonly key: string;
  readonly color: string;
  readonly locator: string;
  readonly selectedText?: string;
}

export interface DrainBookmarkItem {
  readonly key: string;
  readonly locator: string;
  readonly label?: string;
}

export interface DrainPayload {
  readonly noteDelete?: string | null;
  readonly notes?: readonly DrainNoteItem[];
  readonly noteUpdates?: readonly DrainNoteUpdateItem[];
  readonly highlightDeletes?: readonly string[];
  readonly highlights?: readonly DrainHighlightItem[];
  readonly bookmarkDeletes?: readonly string[];
  readonly bookmarks?: readonly DrainBookmarkItem[];
}

export interface ReaderNoteView {
  readonly id: string;
  readonly body: string;
  readonly createdAt: number;
  readonly locator: string;
  readonly selectedText?: string;
  readonly scope?: 'book';
}

export interface ReaderHighlightView {
  readonly id: string;
  readonly color: string;
  readonly locator: string;
  readonly selectedText?: string;
}

export interface ReaderBookmarkView {
  readonly id: string;
  readonly locator: string;
  readonly label?: string;
  readonly createdAt?: number;
}

export interface DrainResult {
  readonly noteKeysProcessed: readonly string[];
  readonly noteUpdateKeysProcessed: readonly string[];
  readonly highlightKeysProcessed: readonly string[];
  readonly bookmarkKeysProcessed: readonly string[];
  readonly noteDeleteProcessed: string | null;
  readonly highlightDeletesProcessed: readonly string[];
  readonly bookmarkDeletesProcessed: readonly string[];
  readonly savedNotes: number;
  readonly savedHighlights: number;
  readonly savedBookmarks: number;
  readonly errors: readonly string[];
}

export function isDrainPayload(data: unknown): data is DrainPayload & { readonly __clio: 'drain' } {
  if (!data || typeof data !== 'object') return false;
  const record = data as Record<string, unknown>;
  return record.__clio === 'drain';
}

export function buildDrainPostScript(): string {
  return `
    (function () {
      if (!window.ReactNativeWebView) return true;
      var payload = {
        __clio: 'drain',
        noteDelete: window.__pendingNoteDelete ?? null,
        notes: window.__pendingNotes ?? [],
        noteUpdates: window.__pendingNoteUpdates ?? [],
        highlightDeletes: window.__pendingHighlightDeletes ?? [],
        highlights: window.__pendingHighlights ?? [],
        bookmarkDeletes: window.__pendingBookmarkDeletes ?? [],
        bookmarks: window.__pendingBookmarks ?? []
      };
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      return true;
    })();
  `;
}

export function buildDrainCleanupScript(result: DrainResult): string {
  const noteKeys = JSON.stringify(result.noteKeysProcessed);
  const noteUpdateKeys = JSON.stringify(result.noteUpdateKeysProcessed);
  const highlightKeys = JSON.stringify(result.highlightKeysProcessed);
  const bookmarkKeys = JSON.stringify(result.bookmarkKeysProcessed);
  const highlightDeletes = JSON.stringify(result.highlightDeletesProcessed);
  const bookmarkDeletes = JSON.stringify(result.bookmarkDeletesProcessed);
  const noteDelete = JSON.stringify(result.noteDeleteProcessed);
  const savedNotes = result.savedNotes;
  const savedHighlights = result.savedHighlights;
  const savedBookmarks = result.savedBookmarks;
  const errors = JSON.stringify(result.errors);

  return `
    (function () {
      var noteKeys = ${noteKeys};
      var noteUpdateKeys = ${noteUpdateKeys};
      var highlightKeys = ${highlightKeys};
      var bookmarkKeys = ${bookmarkKeys};
      var highlightDeletes = ${highlightDeletes};
      var bookmarkDeletes = ${bookmarkDeletes};
      var noteDelete = ${noteDelete};

      if (noteDelete && window.__pendingNoteDelete === noteDelete) {
        window.__pendingNoteDelete = null;
      }
      window.__pendingNotes = (window.__pendingNotes || []).filter(function (n) {
        return noteKeys.indexOf(n.key) === -1;
      });
      window.__pendingNoteUpdates = (window.__pendingNoteUpdates || []).filter(function (n) {
        return noteUpdateKeys.indexOf(n.key) === -1;
      });
      window.__pendingHighlights = (window.__pendingHighlights || []).filter(function (h) {
        return highlightKeys.indexOf(h.key) === -1;
      });
      window.__pendingBookmarks = (window.__pendingBookmarks || []).filter(function (b) {
        return bookmarkKeys.indexOf(b.key) === -1;
      });
      window.__pendingHighlightDeletes = (window.__pendingHighlightDeletes || []).filter(function (id) {
        return highlightDeletes.indexOf(id) === -1;
      });
      window.__pendingBookmarkDeletes = (window.__pendingBookmarkDeletes || []).filter(function (id) {
        return bookmarkDeletes.indexOf(id) === -1;
      });

      var savedNotes = ${savedNotes};
      var savedHighlights = ${savedHighlights};
      var savedBookmarks = ${savedBookmarks};
      var i;
      for (i = 0; i < savedNotes; i++) {
        if (window.__noteSaved) window.__noteSaved();
      }
      for (i = 0; i < savedHighlights; i++) {
        if (window.__highlightSaved) window.__highlightSaved();
      }
      for (i = 0; i < savedBookmarks; i++) {
        if (window.__bookmarkSaved) window.__bookmarkSaved();
      }
      var errors = ${errors};
      for (i = 0; i < errors.length; i++) {
        if (window.__noteError) window.__noteError(errors[i]);
      }
      return true;
    })();
  `;
}

export async function processDrainPayload(
  payload: DrainPayload,
  repository: LibraryRepository,
  bookId: string,
): Promise<DrainResult> {
  const noteKeysProcessed: string[] = [];
  const noteUpdateKeysProcessed: string[] = [];
  const highlightKeysProcessed: string[] = [];
  const bookmarkKeysProcessed: string[] = [];
  const highlightDeletesProcessed: string[] = [];
  const bookmarkDeletesProcessed: string[] = [];
  const errors: string[] = [];
  let savedNotes = 0;
  let savedHighlights = 0;
  let savedBookmarks = 0;
  let noteDeleteProcessed: string | null = null;

  if (payload.noteDelete) {
    try {
      await removeNoteManaged(repository, payload.noteDelete, bookId);
      noteDeleteProcessed = payload.noteDelete;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'note delete failed');
      noteDeleteProcessed = payload.noteDelete;
    }
  }

  for (const item of payload.notes ?? []) {
    noteKeysProcessed.push(item.key);
    try {
      const locator = JSON.parse(item.locator) as ReaderLocator;
      if (item.scope === 'book') {
        await createBookNoteManaged(repository, bookId, locator.format, item.body);
      } else {
        await createNoteManaged(repository, bookId, locator, item.body, {
          ...(item.selectedText !== undefined ? { selectedText: item.selectedText } : {}),
        });
      }
      savedNotes += 1;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'note save failed');
    }
  }

  for (const item of payload.noteUpdates ?? []) {
    noteUpdateKeysProcessed.push(item.key);
    try {
      await updateNoteManaged(repository, item.noteId, bookId, item.body);
      savedNotes += 1;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'note update failed');
    }
  }

  for (const highlightId of payload.highlightDeletes ?? []) {
    highlightDeletesProcessed.push(highlightId);
    try {
      await removeHighlightManaged(repository, highlightId, bookId);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'highlight delete failed');
    }
  }

  for (const item of payload.highlights ?? []) {
    highlightKeysProcessed.push(item.key);
    try {
      const locator = JSON.parse(item.locator);
      await createHighlightManaged(repository, bookId, locator, item.color, {
        ...(item.selectedText !== undefined ? { selectedText: item.selectedText } : {}),
      });
      savedHighlights += 1;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'highlight save failed');
    }
  }

  for (const bookmarkId of payload.bookmarkDeletes ?? []) {
    bookmarkDeletesProcessed.push(bookmarkId);
    try {
      await removeBookmarkManaged(repository, bookmarkId, bookId);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'bookmark delete failed');
    }
  }

  for (const item of payload.bookmarks ?? []) {
    bookmarkKeysProcessed.push(item.key);
    try {
      const locator = JSON.parse(item.locator);
      await createBookmarkManaged(repository, bookId, locator, {
        ...(item.label !== undefined ? { label: item.label } : {}),
      });
      savedBookmarks += 1;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'bookmark save failed');
    }
  }

  return {
    noteKeysProcessed,
    noteUpdateKeysProcessed,
    highlightKeysProcessed,
    bookmarkKeysProcessed,
    noteDeleteProcessed,
    highlightDeletesProcessed,
    bookmarkDeletesProcessed,
    savedNotes,
    savedHighlights,
    savedBookmarks,
    errors,
  };
}

export function toNotesView(notes: Awaited<ReturnType<typeof listNotesManaged>>): ReaderNoteView[] {
  return notes.map((n) => ({
    id: n.id,
    body: n.body,
    createdAt: n.createdAt,
    locator: JSON.stringify(n.locator),
    ...(n.selectedText !== undefined ? { selectedText: n.selectedText } : {}),
    ...(n.scope === 'book' ? { scope: 'book' as const } : {}),
  }));
}

export function toHighlightsView(
  highlights: Awaited<ReturnType<typeof listHighlightsManaged>>,
): ReaderHighlightView[] {
  return highlights.map((h) => ({
    id: h.id,
    color: h.color,
    locator: JSON.stringify(h.locatorStart),
    ...(h.selectedText !== undefined ? { selectedText: h.selectedText } : {}),
  }));
}

export function toBookmarksView(
  bookmarks: Awaited<ReturnType<typeof listBookmarksManaged>>,
): ReaderBookmarkView[] {
  return bookmarks.map((b) => ({
    id: b.id,
    locator: JSON.stringify(b.locator),
    ...(b.label !== undefined ? { label: b.label } : {}),
    createdAt: b.createdAt,
  }));
}

export function buildUpdatesPushScript(views: {
  notes?: readonly ReaderNoteView[];
  highlights?: readonly ReaderHighlightView[];
  bookmarks?: readonly ReaderBookmarkView[];
}): string {
  const parts: string[] = [];
  if (views.notes) {
    parts.push(`window.__updateNotes && window.__updateNotes(${JSON.stringify(views.notes)})`);
  }
  if (views.highlights) {
    parts.push(
      `window.__updateHighlights && window.__updateHighlights(${JSON.stringify(views.highlights)})`,
    );
  }
  if (views.bookmarks) {
    parts.push(
      `window.__updateBookmarks && window.__updateBookmarks(${JSON.stringify(views.bookmarks)})`,
    );
  }
  return `${parts.join(';')}; true;`;
}
