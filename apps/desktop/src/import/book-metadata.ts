import type { BookFormat } from '@clio-reader/domain';
import type { FileSource } from '@clio-reader/reader-core';
import { parseEpub, extractCoverImage } from '@clio-reader/reader-epub';
import { PdfReaderDocument } from '@clio-reader/reader-pdf';
import { CbzReaderDocument } from '@clio-reader/reader-cbz';
import { MarkdownReaderDocument } from '@clio-reader/reader-md';

export interface ExtractedBookMetadata {
  readonly title: string;
  readonly author?: string;
  readonly language?: string;
  readonly coverImage?: string;
}

export class UnreadableBookError extends Error {
  override readonly name = 'UnreadableBookError';

  constructor(
    readonly fileName: string,
    override readonly cause?: unknown,
  ) {
    super(`The file "${fileName}" could not be read as a book`);
  }
}

const PDF_COVER_SCALE = 0.3;

export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

function bytesToDataUrl(data: Uint8Array, mimeType: string): string {
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  return `data:${mimeType};base64,${btoa(binary)}`;
}

async function optional<T>(read: () => Promise<T | undefined | null>): Promise<T | undefined> {
  try {
    return (await read()) ?? undefined;
  } catch {
    return undefined;
  }
}

async function epubMetadata(data: Uint8Array): Promise<Partial<ExtractedBookMetadata>> {
  const parsed = await parseEpub(data);
  const cover = await optional(() => extractCoverImage(data, parsed));
  const { title, creator, language } = parsed.opf.metadata;
  return {
    ...(title ? { title } : {}),
    ...(creator ? { author: creator } : {}),
    ...(language ? { language } : {}),
    ...(cover ? { coverImage: bytesToDataUrl(cover.data, cover.mimeType) } : {}),
  };
}

async function fixedLayoutMetadata(
  doc: PdfReaderDocument | CbzReaderDocument,
  data: Uint8Array,
  readCover: () => Promise<string | null | undefined>,
): Promise<Partial<ExtractedBookMetadata>> {
  await doc.open(data);
  try {
    const meta = await optional(() => doc.getMetadata());
    const cover = await optional(readCover);
    return {
      ...(meta?.title ? { title: meta.title } : {}),
      ...(meta?.author ? { author: meta.author } : {}),
      ...(cover ? { coverImage: cover } : {}),
    };
  } finally {
    await doc.close();
  }
}

async function markdownMetadata(
  source: FileSource,
  data: Uint8Array,
): Promise<Partial<ExtractedBookMetadata>> {
  const doc = new MarkdownReaderDocument(source);
  await doc.open(data);
  try {
    const title = await optional(() => doc.getTitle());
    return title ? { title } : {};
  } finally {
    await doc.close();
  }
}

function readFormatMetadata(
  format: BookFormat,
  source: FileSource,
  data: Uint8Array,
): Promise<Partial<ExtractedBookMetadata>> {
  switch (format) {
    case 'epub':
      return epubMetadata(data);
    case 'pdf': {
      const doc = new PdfReaderDocument(source);
      return fixedLayoutMetadata(doc, data, () => doc.getCoverImageDataUrl(PDF_COVER_SCALE));
    }
    case 'cbz': {
      const doc = new CbzReaderDocument(source);
      return fixedLayoutMetadata(doc, data, () => doc.getCoverImageDataUrl());
    }
    case 'md':
      return markdownMetadata(source, data);
  }
}

/**
 * Lee título, autor, idioma y portada del archivo. Si el archivo no se puede
 * abrir como libro de su formato lanza `UnreadableBookError`: un archivo
 * dañado no debe entrar en la biblioteca. Los datos opcionales (portada,
 * metadatos) que fallen se omiten.
 */
export async function extractBookMetadata(
  format: BookFormat,
  source: FileSource,
  data: Uint8Array,
): Promise<ExtractedBookMetadata> {
  let extracted: Partial<ExtractedBookMetadata>;
  try {
    extracted = await readFormatMetadata(format, source, data);
  } catch (error) {
    throw new UnreadableBookError(source.name, error);
  }
  return { title: titleFromFileName(source.name), ...extracted };
}
