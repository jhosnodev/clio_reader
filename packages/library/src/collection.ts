import type { Book, BookFormat, ReadingStatus } from '@clio-reader/domain';

export type CollectionStatusFilter = 'all' | ReadingStatus;
export type CollectionFormatFilter = 'all' | BookFormat;
export type CollectionSort = 'title' | 'author' | 'language' | 'status';

export interface CollectionQuery {
  readonly status?: CollectionStatusFilter;
  readonly format?: CollectionFormatFilter;
  readonly language?: string;
  readonly query?: string;
  readonly sort?: CollectionSort;
}

const STATUS_ORDER: Record<ReadingStatus, number> = { reading: 0, unread: 1, opened: 2 };

export function getReadingStatus(book: Book): ReadingStatus {
  if (book.readingStatus) return book.readingStatus;
  if (book.lastOpenedAt) return 'opened';
  return 'unread';
}

/** Filtra y ordena la colección como la vista Colección (búsqueda por título o autor). */
export function filterBookCollection(
  books: readonly Book[],
  options: CollectionQuery = {},
): Book[] {
  const status = options.status ?? 'all';
  const format = options.format ?? 'all';
  const language = options.language ?? 'all';
  const query = (options.query ?? '').trim().toLowerCase();

  const list = books.filter((book) => {
    if (status !== 'all' && getReadingStatus(book) !== status) return false;
    if (format !== 'all' && book.format !== format) return false;
    if (language !== 'all' && book.language !== language) return false;
    if (query) {
      const inTitle = book.title.toLowerCase().includes(query);
      const inAuthor = book.author?.toLowerCase().includes(query) ?? false;
      if (!inTitle && !inAuthor) return false;
    }
    return true;
  });

  switch (options.sort ?? 'title') {
    case 'title':
      return list.sort((a, b) => a.title.localeCompare(b.title, 'es'));
    case 'author':
      return list.sort((a, b) => (a.author ?? '').localeCompare(b.author ?? '', 'es'));
    case 'language':
      return list.sort((a, b) => (a.language ?? '').localeCompare(b.language ?? '', 'es'));
    case 'status':
      return list.sort(
        (a, b) => STATUS_ORDER[getReadingStatus(a)] - STATUS_ORDER[getReadingStatus(b)],
      );
  }
}

export function recentlyOpenedBooks(books: readonly Book[], limit = 5): Book[] {
  return books
    .filter((book) => book.lastOpenedAt)
    .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
    .slice(0, limit);
}

export function recentlyAddedBooks(books: readonly Book[], limit = 5): Book[] {
  return [...books].sort((a, b) => b.addedAt - a.addedAt).slice(0, limit);
}

export function collectionLanguages(books: readonly Book[]): string[] {
  const languages = new Set<string>();
  for (const book of books) {
    if (book.language) languages.add(book.language);
  }
  return [...languages].sort();
}

export function countReadingBooks(books: readonly Book[]): number {
  return books.filter((book) => getReadingStatus(book) === 'reading').length;
}
