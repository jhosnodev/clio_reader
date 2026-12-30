import type { Book } from '@clio-reader/domain';
import {
  exportAnnotations,
  exportAnnotationsToMarkdown,
  importAnnotationsMarkdownFile,
  type AnnotationMarkdownLabels,
  type AnnotationsImportRepository,
  type ImportAnnotationsOutcome,
} from '@clio-reader/annotations';

export type { ImportAnnotationsOutcome };

export type AnnotationsTransferRepository = AnnotationsImportRepository;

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
  return importAnnotationsMarkdownFile(repo, books, selectedBookId, markdown);
}
