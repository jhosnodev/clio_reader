import type { Book } from '@clio-reader/domain';

export const INDEX_LIMIT = 6;

/** Primero lo que se está leyendo y luego lo recién añadido, sin repetir libros. */
export function selectIndexBooks(
  recentBooks: readonly Book[],
  addedBooks: readonly Book[],
  limit: number = INDEX_LIMIT,
): readonly Book[] {
  const seen = new Set<string>();
  return [...recentBooks, ...addedBooks]
    .filter((book) => {
      if (seen.has(book.id)) return false;
      seen.add(book.id);
      return true;
    })
    .slice(0, limit);
}
