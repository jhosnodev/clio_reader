import { describe, expect, it } from 'vitest';
import type { Book, Note } from '@clio-reader/domain';

import { followClioLink, resolveClioLink, type ClioLinkRepository } from './clio-link';

const book: Book = {
  id: 'b1',
  uri: 'file:///b1.epub',
  title: 'Alicia',
  format: 'epub',
  addedAt: 1,
  status: 'available',
};
const locator = { format: 'epub', href: 'c1.xhtml', positionOrder: 2 } as const;
const note: Note = { id: 'n1', bookId: 'b1', locator, body: 'x', createdAt: 1, updatedAt: 1 };
const repository: ClioLinkRepository = {
  getBook: async (id) => (id === 'b1' ? book : undefined),
  listNotes: async () => [note, { ...note, id: 'general', scope: 'book' }],
  listHighlights: async () => [],
  listBookmarks: async () => [{ id: 'm1', bookId: 'b1', locator, createdAt: 1 }],
};
const resolve = (annotationId?: string, bookId = 'b1') =>
  resolveClioLink(repository, annotationId ? { bookId, annotationId } : { bookId });

describe('resolveClioLink', () => {
  it('devuelve la posición de la anotación', async () => {
    const expected = { book, locator: JSON.stringify(locator), annotationMissing: false };
    expect(await resolve('n1')).toEqual(expected);
    expect(await resolve('m1')).toEqual(expected);
  });
  it('abre el libro sin posición para notas generales o sin anotación', async () => {
    expect(await resolve('general')).toEqual({ book, annotationMissing: false });
    expect(await resolve()).toEqual({ book, annotationMissing: false });
  });
  it('distingue anotación y libro inexistentes', async () => {
    expect(await resolve('nada')).toEqual({ book, annotationMissing: true });
    expect(await resolve('n1', 'otro')).toBeNull();
  });
});

describe('followClioLink', () => {
  const follow = async (
    options: {
      openBookId?: string;
      ready?: boolean;
      flush?: () => Promise<void>;
    },
    annotationId = 'n1',
    bookId = 'b1',
  ): Promise<string[]> => {
    const calls: string[] = [];
    const reader = {
      flush: async () => {
        calls.push('flush');
        await options.flush?.();
        calls.push('guardado');
      },
      goTo: async () => {
        calls.push('goTo');
        return options.ready ?? true;
      },
    };
    await followClioLink(
      repository,
      { bookId, annotationId },
      {
        openBookId: () => options.openBookId ?? null,
        reader: () => (options.openBookId ? reader : null),
        openBook: async (target, position) => {
          calls.push(`abrir ${target.id}${position ? ' en posición' : ''}`);
        },
        notify: (key) => calls.push(key),
      },
    ).catch((err: Error) => calls.push(err.message));
    return calls;
  };

  it('abre el libro desde la biblioteca', async () => {
    expect(await follow({})).toEqual(['abrir b1 en posición']);
  });

  it('no cambia de libro hasta que se guardan las notas pendientes', async () => {
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
    expect(await follow({ openBookId: 'otro', flush })).toEqual([
      'flush',
      'guardado',
      'abrir b1 en posición',
    ]);
  });

  it('deja abierto el libro si no se pudieron guardar', async () => {
    const flush = (): Promise<void> => Promise.reject(new Error('disco lleno'));
    expect(await follow({ openBookId: 'otro', flush })).toEqual(['flush', 'disco lleno']);
  });

  it('en el mismo libro navega sin cerrarlo', async () => {
    expect(await follow({ openBookId: 'b1' })).toEqual(['goTo']);
    expect(await follow({ openBookId: 'b1' }, 'general')).toEqual([]);
  });

  it('reabre el mismo libro si el lector no estaba listo', async () => {
    expect(await follow({ openBookId: 'b1', ready: false })).toEqual([
      'goTo',
      'flush',
      'guardado',
      'abrir b1 en posición',
    ]);
  });

  it('avisa si falta el libro o la anotación', async () => {
    expect(await follow({ openBookId: 'otro' }, 'n1', 'zzz')).toEqual(['link.bookNotFound']);
    expect(await follow({}, 'nada')).toEqual(['link.annotationNotFound', 'abrir b1']);
  });
});
