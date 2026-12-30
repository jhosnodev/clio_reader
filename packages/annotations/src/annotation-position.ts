import type { ReaderLocator } from '@clio-reader/domain';
import { translate, type Locale } from '@clio-reader/i18n';

/** Clave de posición ordenable que combina progreso de libro y ancla en el capítulo. */
export function annotationPositionKey(locator: ReaderLocator): number {
  let base = 0;
  if ('progression' in locator && locator.progression !== undefined) {
    base = locator.progression;
  } else if ('positionOrder' in locator && locator.positionOrder !== undefined) {
    base = locator.positionOrder;
  } else if ('page' in locator && locator.page !== undefined) {
    base = locator.page;
  }
  const anchor = 'anchor' in locator ? locator.anchor : undefined;
  return base * 1_000_000 + (anchor?.start ?? 0);
}

/** Texto corto de ubicación para listas de anotaciones y marcadores. */
export function formatLocatorLabel(locator: ReaderLocator, locale: Locale): string {
  switch (locator.format) {
    case 'epub':
      if (typeof locator.progression === 'number') {
        return `${Math.round(locator.progression * 100)}%`;
      }
      return locator.href || 'EPUB';
    case 'pdf':
    case 'cbz':
      return translate(locale, 'library.locator.page', { page: locator.page ?? 0 });
    case 'md':
      if (locator.href) return locator.href;
      if (typeof locator.offset === 'number') {
        return translate(locale, 'library.locator.offset', { offset: locator.offset });
      }
      return 'Markdown';
  }
}
