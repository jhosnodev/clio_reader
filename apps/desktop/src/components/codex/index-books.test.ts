import { describe, expect, it } from 'vitest';
import type { Book } from '@clio-reader/domain';

import { selectIndexBooks } from './index-books';

const book = (id: string): Book => ({
  id,
  uri: id,
  title: id,
  format: 'epub',
  addedAt: 0,
  status: 'available',
});
const ids = (books: readonly Book[]): string[] => books.map((item) => item.id);

describe('selectIndexBooks', () => {
  it('pone primero los abiertos y no repite libros', () => {
    const [a, b, c] = [book('a'), book('b'), book('c')] as const;
    expect(ids(selectIndexBooks([b, a], [c, b, a]))).toEqual(['b', 'a', 'c']);
  });

  it('respeta el límite y acepta una biblioteca vacía', () => {
    expect(selectIndexBooks([], ['a', 'b', 'c'].map(book), 2)).toHaveLength(2);
    expect(selectIndexBooks([], [])).toEqual([]);
  });
});
