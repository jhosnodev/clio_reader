import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Note } from '@clio-reader/domain';
import { importAnnotationsFromMarkdown } from '@clio-reader/annotations';

import { AnnotationsExporter, exportFileName } from './annotations-exporter';

const book: Book = {
  id: 'b1',
  uri: 'file:///b1.epub',
  title: 'Alicia: ¿quién?',
  format: 'epub',
  addedAt: 1,
  status: 'available',
};
const note = (bookId: string, body: string): Note => ({
  id: `${bookId}-n1`,
  bookId,
  locator: { format: 'epub', href: 'c1.xhtml', positionOrder: 0 },
  body,
  createdAt: 1,
  updatedAt: 1,
});

describe('AnnotationsExporter', () => {
  let folder: string;
  let books: Book[];
  let notes: Note[];
  let exporter: AnnotationsExporter;
  const read = (target: Book): Promise<string> =>
    readFile(join(folder, exportFileName(target)), 'utf-8');
  const exportAll = async (): Promise<void> => {
    exporter.schedule();
    await exporter.flush();
  };

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'clio-export-'));
    books = [book, { ...book, id: 'b2', title: 'Otro' }];
    notes = [note('b1', 'Hola')];
    exporter = new AnnotationsExporter({
      repository: {
        listBooks: async () => books,
        listNotes: async (id) => notes.filter((n) => n.bookId === id),
        listHighlights: async () => [],
        listBookmarks: async () => [],
      },
      getLocale: () => 'es',
      delayMs: 10,
    });
    exporter.setFolder(folder);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    exporter.setFolder(null);
    await rm(folder, { recursive: true, force: true });
  });

  it('escribe un archivo reimportable solo para los libros con anotaciones', async () => {
    await exportAll();
    expect(await readdir(folder)).toEqual([exportFileName(book)]);
    const { result, meta } = importAnnotationsFromMarkdown(await read(book), 'b1');
    expect(meta.bookId).toBe('b1');
    expect(result.notesImported).toBe(1);
  });

  it('exporta solo tras un cambio, sin que nadie lo pida', async () => {
    exporter.schedule('b1');
    await vi.waitFor(async () => expect(await read(book)).toContain('Hola'));
  });

  it('no reescribe si solo cambiaría la fecha', async () => {
    await exportAll();
    const path = join(folder, exportFileName(book));
    const before = (await stat(path)).mtimeMs;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await exportAll();
    expect((await stat(path)).mtimeMs).toBe(before);
  });

  it('refleja que el libro se quedó sin anotaciones', async () => {
    await exportAll();
    notes = [];
    await exportAll();
    expect(await read(book)).not.toContain('clio:note');
  });

  it('conserva el archivo de un libro eliminado de la biblioteca', async () => {
    await exportAll();
    books = [];
    await exportAll();
    expect(await readdir(folder)).toHaveLength(1);
  });

  it('sustituye el archivo al cambiar el título, sin tocar archivos ajenos', async () => {
    await exportAll();
    await writeFile(join(folder, 'mio--b1.md'), '# Mío');
    books = [{ ...book, title: 'Nuevo' }];
    await exportAll();
    expect((await readdir(folder)).sort()).toEqual(['Nuevo--b1.md', 'mio--b1.md']);
  });

  it('informa del fallo si la carpeta no existe y no la crea', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const missing = join(folder, 'no-existe');
    exporter.setFolder(missing);
    await exportAll();
    expect(exporter.lastError).toContain('no-existe');
    await expect(stat(missing)).rejects.toThrow();
  });
});
