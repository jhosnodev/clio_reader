import type { Book, Bookmark, Highlight, Note } from '@clio-reader/domain';
import {
  exportAnnotations,
  exportAnnotationsToMarkdown,
  importAnnotations,
  importAnnotationsFromMarkdown,
  readAnnotationMarkdownMeta,
  type AnnotationMarkdownLabels,
} from '@clio-reader/annotations';

export interface AnnotationsTransferRepository {
  listBookmarks(bookId: string): Promise<readonly Bookmark[]>;
  saveBookmark(bookmark: Bookmark): Promise<void>;
  listNotes(bookId: string): Promise<readonly Note[]>;
  saveNote(note: Note): Promise<void>;
  listHighlights(bookId: string): Promise<readonly Highlight[]>;
  saveHighlight(highlight: Highlight): Promise<void>;
}

export type ImportAnnotationsOutcome =
  | { readonly status: 'invalid' }
  | { readonly status: 'empty' }
  | { readonly status: 'wrongBook'; readonly total: number; readonly targetTitle: string }
  | { readonly status: 'otherBook'; readonly total: number; readonly targetTitle: string }
  | { readonly status: 'ok'; readonly total: number };

export async function buildAnnotationsMarkdown(
  repo: AnnotationsTransferRepository,
  book: Book,
  labels?: AnnotationMarkdownLabels,
): Promise<string> {
  const data = await exportAnnotations(repo, book.id);
  return exportAnnotationsToMarkdown(data, {
    bookTitle: book.title,
    bookFormat: book.format,
    ...(labels ? { labels } : {}),
    ...(book.fileHash ? { fileHash: book.fileHash } : {}),
  });
}

export async function shareAnnotationsMarkdown(markdown: string, bookTitle: string): Promise<void> {
  const Sharing = await import('expo-sharing');
  const FileSystem = await import('expo-file-system');
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device');
  }
  const baseName =
    bookTitle.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'anotaciones';
  const path = `${FileSystem.cacheDirectory}${baseName}-anotaciones.md`;
  await FileSystem.writeAsStringAsync(path, markdown, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  await Sharing.shareAsync(path, {
    mimeType: 'text/markdown',
    dialogTitle: `${baseName}-anotaciones.md`,
    UTI: 'net.daringfireball.markdown',
  });
}

export async function importAnnotationsMarkdown(
  repo: AnnotationsTransferRepository,
  books: readonly Book[],
  selectedBookId: string,
  markdown: string,
): Promise<ImportAnnotationsOutcome> {
  const meta = readAnnotationMarkdownMeta(markdown);
  const hasClioBlocks = /clio:(highlight|note|bookmark)/.test(markdown);
  if (meta.version !== 1 && !hasClioBlocks) {
    return { status: 'invalid' };
  }

  let targetBookId = selectedBookId;
  let fallback = false;
  if (meta.bookId === selectedBookId) {
    targetBookId = selectedBookId;
  } else if (meta.bookId && books.some((b) => b.id === meta.bookId)) {
    targetBookId = meta.bookId;
  } else {
    const hashMatch = meta.fileHash
      ? books.find((b) => b.fileHash && b.fileHash === meta.fileHash)
      : undefined;
    if (hashMatch) {
      targetBookId = hashMatch.id;
    } else {
      targetBookId = selectedBookId;
      fallback = true;
    }
  }

  const { data } = importAnnotationsFromMarkdown(markdown, targetBookId);
  const imported = await importAnnotations(repo, targetBookId, data);
  const total = imported.bookmarksImported + imported.notesImported + imported.highlightsImported;
  const targetTitle = books.find((b) => b.id === targetBookId)?.title ?? targetBookId;

  if (total === 0) {
    return { status: 'empty' };
  }
  if (fallback) {
    return { status: 'wrongBook', total, targetTitle };
  }
  if (targetBookId !== selectedBookId) {
    return { status: 'otherBook', total, targetTitle };
  }
  return { status: 'ok', total };
}
