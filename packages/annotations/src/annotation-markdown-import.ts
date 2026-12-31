import type { Book, Bookmark, Highlight, Note } from '@clio-reader/domain';

import { importAnnotations } from './annotation-export.js';
import {
  importAnnotationsFromMarkdown,
  readAnnotationMarkdownMeta,
} from './annotation-markdown.js';

export interface AnnotationsImportRepository {
  listBookmarks(bookId: string): Promise<readonly Bookmark[]>;
  saveBookmark(bookmark: Bookmark): Promise<void>;
  listNotes(bookId: string): Promise<readonly Note[]>;
  saveNote(note: Note): Promise<void>;
  listHighlights(bookId: string): Promise<readonly Highlight[]>;
  saveHighlight(highlight: Highlight): Promise<void>;
}

export type ImportTargetBook = Pick<Book, 'id' | 'title' | 'fileHash'>;

export type ImportAnnotationsOutcome =
  | { readonly status: 'invalid' }
  | { readonly status: 'empty'; readonly targetBookId: string; readonly skipped: number }
  | {
      readonly status: 'wrongBook' | 'otherBook' | 'ok';
      readonly targetBookId: string;
      readonly targetTitle: string;
      readonly total: number;
      readonly skipped: number;
    };

const CLIO_BLOCK = /clio:(highlight|note|bookmark)/;

/**
 * Libro donde importar: el del archivo si está en la biblioteca, si no el que
 * tenga el mismo `fileHash`, y si no el seleccionado (`fallback`).
 */
export function resolveImportTargetBook(
  meta: { readonly bookId: string | null; readonly fileHash: string | null },
  books: readonly ImportTargetBook[],
  selectedBookId: string,
): { readonly targetBookId: string; readonly fallback: boolean } {
  if (meta.bookId === selectedBookId) return { targetBookId: selectedBookId, fallback: false };
  if (meta.bookId && books.some((b) => b.id === meta.bookId)) {
    return { targetBookId: meta.bookId, fallback: false };
  }
  const hashMatch = meta.fileHash
    ? books.find((b) => b.fileHash && b.fileHash === meta.fileHash)
    : undefined;
  if (hashMatch) return { targetBookId: hashMatch.id, fallback: false };
  return { targetBookId: selectedBookId, fallback: true };
}

/**
 * Importa un Markdown de anotaciones en la biblioteca. `total` cuenta lo que
 * realmente se guardó (sin las que ya existían); `skipped`, los bloques del
 * archivo dañados o inválidos que se descartaron.
 */
export async function importAnnotationsMarkdownFile(
  repo: AnnotationsImportRepository,
  books: readonly ImportTargetBook[],
  selectedBookId: string,
  markdown: string,
): Promise<ImportAnnotationsOutcome> {
  const meta = readAnnotationMarkdownMeta(markdown);
  if (meta.version !== 1 && !CLIO_BLOCK.test(markdown)) return { status: 'invalid' };

  const { targetBookId, fallback } = resolveImportTargetBook(meta, books, selectedBookId);
  const { data, result } = importAnnotationsFromMarkdown(markdown, targetBookId);
  const imported = await importAnnotations(repo, targetBookId, data);
  const total = imported.bookmarksImported + imported.notesImported + imported.highlightsImported;
  const skipped = result.skipped;

  if (total === 0) return { status: 'empty', targetBookId, skipped };
  const targetTitle = books.find((b) => b.id === targetBookId)?.title ?? targetBookId;
  const status = fallback ? 'wrongBook' : targetBookId !== selectedBookId ? 'otherBook' : 'ok';
  return { status, targetBookId, targetTitle, total, skipped };
}
