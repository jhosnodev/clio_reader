/** Enlaces entre Clio Reader y Obsidian. Solo transportan IDs, nunca rutas ni posiciones. */

export const CLIO_PROTOCOL = 'clio';

export interface AnnotationLink {
  readonly bookId: string;
  readonly annotationId?: string;
}

const MAX_ID_LENGTH = 256;

function readId(params: URLSearchParams, name: string): string | undefined {
  const value = params.get(name)?.trim();
  return value && value.length <= MAX_ID_LENGTH ? value : undefined;
}

/** Interpreta `clio://open?book=…&annotation=…`; `null` si no es un enlace válido. */
export function parseClioLink(raw: string): AnnotationLink | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== `${CLIO_PROTOCOL}:` || url.hostname !== 'open') return null;
  const bookId = readId(url.searchParams, 'book');
  if (!bookId) return null;
  const annotationId = readId(url.searchParams, 'annotation');
  return annotationId ? { bookId, annotationId } : { bookId };
}

/** Primer enlace de Clio entre los argumentos con los que el sistema abrió la app. */
export function findClioLink(argv: readonly string[]): AnnotationLink | null {
  for (const argument of argv) {
    const link = parseClioLink(argument);
    if (link) return link;
  }
  return null;
}

/** Enlace que atiende el plugin de Obsidian; sin `vault` se usa el último activo. */
export function obsidianLink(link: AnnotationLink, vault?: string): string {
  const params = [
    ...(vault ? [['vault', vault]] : []),
    ['book', link.bookId],
    ...(link.annotationId ? [['annotation', link.annotationId]] : []),
  ];
  const query = params.map(([key, value]) => `${key}=${encodeURIComponent(value ?? '')}`);
  return `obsidian://clio?${query.join('&')}`;
}
