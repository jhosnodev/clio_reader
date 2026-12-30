import { describe, expect, it } from 'vitest';

import { extractBookMetadata, titleFromFileName, UnreadableBookError } from './book-metadata';

const source = (name: string) => ({ uri: `/books/${name}`, name });

describe('extractBookMetadata', () => {
  it('reads the title of a valid Markdown book', async () => {
    const metadata = await extractBookMetadata(
      'md',
      source('notas.md'),
      new TextEncoder().encode('# Cuaderno de bitácora\n\nTexto.'),
    );
    expect(metadata.title).toBe('Cuaderno de bitácora');
  });

  it('rejects a damaged EPUB with UnreadableBookError', async () => {
    const damaged = new TextEncoder().encode('esto no es un zip');
    const error = await extractBookMetadata('epub', source('roto.epub'), damaged).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(UnreadableBookError);
    expect((error as UnreadableBookError).fileName).toBe('roto.epub');
  });

  it('falls back to the file name when the book has no title', async () => {
    const metadata = await extractBookMetadata(
      'md',
      source('apuntes.md'),
      new TextEncoder().encode('solo texto, sin encabezados'),
    );
    expect(metadata.title).toBe('apuntes');
  });
});

describe('titleFromFileName', () => {
  it('drops the extension', () => {
    expect(titleFromFileName('mi.libro.epub')).toBe('mi.libro');
  });
});
