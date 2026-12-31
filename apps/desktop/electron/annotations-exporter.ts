/**
 * Mantiene al día una carpeta con un Markdown por libro (formato F-008) para
 * que el plugin de Obsidian la lea sin exportar a mano.
 */
import { readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import { join } from 'path';
import type { Book, Bookmark, Highlight, Note } from '@clio-reader/domain';
import {
  exportAnnotations,
  exportAnnotationsToMarkdown,
  readAnnotationMarkdownMeta,
} from '@clio-reader/annotations';
import { annotationMarkdownLabels, type Locale } from '@clio-reader/i18n';

const DEFAULT_DELAY_MS = 1000;

export interface AnnotationsExportRepository {
  listBooks(): Promise<readonly Book[]>;
  listBookmarks(bookId: string): Promise<readonly Bookmark[]>;
  listNotes(bookId: string): Promise<readonly Note[]>;
  listHighlights(bookId: string): Promise<readonly Highlight[]>;
}

export interface AnnotationsExporterOptions {
  readonly repository: AnnotationsExportRepository;
  readonly getLocale: () => Locale;
  readonly delayMs?: number;
}

function safeName(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
}

export function exportFileName(book: Pick<Book, 'id' | 'title'>): string {
  const title = safeName(book.title).slice(0, 80) || 'anotaciones';
  return `${title}--${safeName(book.id)}.md`;
}

function withoutDate(markdown: string): string {
  return markdown.replace(/^exportedAt: .*$/m, '');
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export class AnnotationsExporter {
  private folder: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Libros por exportar; `all` cuando no se sabe cuál cambió. */
  private pending: Set<string> | 'all' = new Set();
  private running: Promise<void> = Promise.resolve();
  private error: string | null = null;

  constructor(private readonly options: AnnotationsExporterOptions) {}

  /** Motivo por el que falló la última exportación, o `null` si fue bien. */
  get lastError(): string | null {
    return this.error;
  }

  get hasPending(): boolean {
    return this.folder !== null && (this.pending === 'all' || this.pending.size > 0);
  }

  setFolder(folder: string | null): void {
    this.folder = folder;
    this.error = null;
    this.pending = new Set();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Programa la exportación de un libro, o de todos si no se indica. */
  schedule(bookId?: string): void {
    if (!this.folder) return;
    if (bookId === undefined) this.pending = 'all';
    else if (this.pending !== 'all') this.pending.add(bookId);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.options.delayMs ?? DEFAULT_DELAY_MS);
  }

  /** Escribe ya lo pendiente. No lanza: el fallo queda en `lastError`. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.running = this.running.then(() => this.exportPending());
    return this.running;
  }

  private async exportPending(): Promise<void> {
    const { folder, pending } = this;
    if (!folder || !this.hasPending) return;
    this.pending = new Set();
    try {
      // Si la carpeta desapareció (p. ej. un disco sin montar) no se recrea.
      if (!(await stat(folder)).isDirectory()) throw new Error(`No es una carpeta: ${folder}`);
      const books = await this.options.repository.listBooks();
      const existing = await readdir(folder);
      for (const book of books) {
        if (pending === 'all' || pending.has(book.id))
          await this.exportBook(folder, book, existing);
      }
      this.error = null;
    } catch (err) {
      console.error('[obsidian] no se pudieron exportar las anotaciones:', err);
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  private async exportBook(folder: string, book: Book, existing: readonly string[]): Promise<void> {
    const data = await exportAnnotations(this.options.repository, book.id);
    const fileName = exportFileName(book);
    const path = join(folder, fileName);
    const current = await readIfExists(path);

    // Exports del mismo libro con un título anterior.
    const outdated: string[] = [];
    for (const name of existing) {
      if (name === fileName || !name.endsWith(`--${safeName(book.id)}.md`)) continue;
      const content = await readIfExists(join(folder, name));
      if (content !== null && readAnnotationMarkdownMeta(content).bookId === book.id) {
        outdated.push(name);
      }
    }

    const isEmpty = data.notes.length + data.highlights.length + data.bookmarks.length === 0;
    if (isEmpty && current === null && outdated.length === 0) return;

    const markdown = exportAnnotationsToMarkdown(data, {
      bookTitle: book.title,
      bookFormat: book.format,
      labels: annotationMarkdownLabels(this.options.getLocale()),
      ...(book.fileHash ? { fileHash: book.fileHash } : {}),
    });
    if (current === null || withoutDate(current) !== withoutDate(markdown)) {
      const temporary = join(folder, `.${fileName}.tmp`);
      await writeFile(temporary, markdown, 'utf-8');
      await rename(temporary, path);
    }
    for (const name of outdated) await rm(join(folder, name), { force: true });
  }
}
