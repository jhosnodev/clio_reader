import { describe, expect, it } from 'vitest';
import type { Book } from '@clio-reader/domain';

import {
  collectionLanguages,
  countReadingBooks,
  filterBookCollection,
  getReadingStatus,
  recentlyAddedBooks,
  recentlyOpenedBooks,
} from '../src/collection.js';

function book(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id,
    uri: `file:///${id}`,
    title: id,
    format: 'epub',
    addedAt: 0,
    status: 'available',
    ...overrides,
  };
}

const LIBRARY: readonly Book[] = [
  book('b', {
    title: 'Bodas de sangre',
    author: 'Lorca',
    language: 'es',
    readingStatus: 'reading',
    addedAt: 3,
    lastOpenedAt: 30,
  }),
  book('a', {
    title: 'Alice',
    author: 'Carroll',
    language: 'en',
    format: 'pdf',
    addedAt: 1,
    lastOpenedAt: 10,
  }),
  book('c', { title: 'Cómic', format: 'cbz', addedAt: 2 }),
];

describe('getReadingStatus', () => {
  it('usa el estado guardado, luego lastOpenedAt, luego unread', () => {
    expect(getReadingStatus(book('x', { readingStatus: 'reading' }))).toBe('reading');
    expect(getReadingStatus(book('x', { lastOpenedAt: 5 }))).toBe('opened');
    expect(getReadingStatus(book('x'))).toBe('unread');
  });
});

describe('filterBookCollection', () => {
  it('sin opciones ordena por título', () => {
    expect(filterBookCollection(LIBRARY).map((b) => b.id)).toEqual(['a', 'b', 'c']);
  });

  it('filtra por estado, formato e idioma', () => {
    expect(filterBookCollection(LIBRARY, { status: 'opened' }).map((b) => b.id)).toEqual(['a']);
    expect(filterBookCollection(LIBRARY, { format: 'cbz' }).map((b) => b.id)).toEqual(['c']);
    expect(filterBookCollection(LIBRARY, { language: 'es' }).map((b) => b.id)).toEqual(['b']);
  });

  it('busca en título y autor sin distinguir mayúsculas', () => {
    expect(filterBookCollection(LIBRARY, { query: 'LORCA' }).map((b) => b.id)).toEqual(['b']);
    expect(filterBookCollection(LIBRARY, { query: ' ali ' }).map((b) => b.id)).toEqual(['a']);
    expect(filterBookCollection(LIBRARY, { query: 'zzz' })).toEqual([]);
  });

  it('ordena por autor y por estado de lectura', () => {
    expect(filterBookCollection(LIBRARY, { sort: 'author' }).map((b) => b.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(filterBookCollection(LIBRARY, { sort: 'status' }).map((b) => b.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  it('no muta la lista original', () => {
    const before = LIBRARY.map((b) => b.id);
    filterBookCollection(LIBRARY, { sort: 'status' });
    expect(LIBRARY.map((b) => b.id)).toEqual(before);
  });
});

describe('secciones de inicio', () => {
  it('recientes abiertos excluye los nunca abiertos y ordena por apertura', () => {
    expect(recentlyOpenedBooks(LIBRARY).map((b) => b.id)).toEqual(['b', 'a']);
  });

  it('añadidos recientemente ordena por fecha de alta y respeta el límite', () => {
    expect(recentlyAddedBooks(LIBRARY, 2).map((b) => b.id)).toEqual(['b', 'c']);
  });

  it('idiomas disponibles y conteo en lectura', () => {
    expect(collectionLanguages(LIBRARY)).toEqual(['en', 'es']);
    expect(countReadingBooks(LIBRARY)).toBe(1);
  });
});
