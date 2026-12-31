import type { AnnotationLink } from '@clio-reader/annotations';
import type { Book, Bookmark, Highlight, Note } from '@clio-reader/domain';

export interface ClioLinkRepository {
  getBook(bookId: string): Promise<Book | undefined>;
  listNotes(bookId: string): Promise<readonly Note[]>;
  listHighlights(bookId: string): Promise<readonly Highlight[]>;
  listBookmarks(bookId: string): Promise<readonly Bookmark[]>;
}

export interface ClioLinkTarget {
  readonly book: Book;
  /** Locator serializado; ausente en notas generales, que no tienen posición. */
  readonly locator?: string;
  readonly annotationMissing: boolean;
}

/** Busca en la biblioteca lo que pide un enlace; `null` si el libro no está. */
export async function resolveClioLink(
  repository: ClioLinkRepository,
  { bookId, annotationId }: AnnotationLink,
): Promise<ClioLinkTarget | null> {
  const book = await repository.getBook(bookId);
  if (!book) return null;
  if (!annotationId) return { book, annotationMissing: false };

  const [notes, highlights, bookmarks] = await Promise.all([
    repository.listNotes(bookId),
    repository.listHighlights(bookId),
    repository.listBookmarks(bookId),
  ]);
  const note = notes.find((item) => item.id === annotationId);
  if (note?.scope === 'book') return { book, annotationMissing: false };
  const locator =
    note?.locator ??
    highlights.find((item) => item.id === annotationId)?.locatorStart ??
    bookmarks.find((item) => item.id === annotationId)?.locator;
  return locator
    ? { book, locator: JSON.stringify(locator), annotationMissing: false }
    : { book, annotationMissing: true };
}

/** Lo que App necesita del lector abierto para atender un enlace `clio://`. */
export interface ReaderController {
  /** Guarda notas y progreso pendientes. */
  flush(): Promise<void>;
  /** Va a una posición del libro abierto; `false` si el lector aún no está listo. */
  goTo(locator: string): Promise<boolean>;
}

export interface ClioLinkHost {
  /** ID del libro abierto en este momento, si hay alguno. */
  openBookId(): string | null;
  reader(): ReaderController | null;
  openBook(book: Book, locator?: string): Promise<void>;
  notify(key: 'link.bookNotFound' | 'link.annotationNotFound'): void;
}

/**
 * Lleva la app a lo que pide un enlace. Antes de sustituir el libro abierto
 * espera a que se guarden sus notas; si eso falla, el libro no se cierra.
 */
export async function followClioLink(
  repository: ClioLinkRepository,
  link: AnnotationLink,
  host: ClioLinkHost,
): Promise<void> {
  const target = await resolveClioLink(repository, link);
  if (!target) {
    host.notify('link.bookNotFound');
    return;
  }
  if (target.annotationMissing) host.notify('link.annotationNotFound');
  const { book, locator } = target;
  if (host.openBookId() === book.id) {
    if (!locator || (await host.reader()?.goTo(locator))) return;
  }
  await host.reader()?.flush();
  await host.openBook(book, locator);
}
