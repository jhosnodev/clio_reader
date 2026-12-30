import { describe, expect, it } from 'vitest';

import { annotationPositionKey, formatLocatorLabel } from '../src/annotation-position.js';

describe('annotationPositionKey', () => {
  it('ordena por progreso y desempata por el ancla del capítulo', () => {
    const early = annotationPositionKey({
      format: 'epub',
      href: 'c1.xhtml',
      progression: 0.2,
      anchor: { start: 500, end: 510 },
    });
    const sameChapterLater = annotationPositionKey({
      format: 'epub',
      href: 'c1.xhtml',
      progression: 0.2,
      anchor: { start: 900, end: 910 },
    });
    const nextChapter = annotationPositionKey({
      format: 'epub',
      href: 'c2.xhtml',
      progression: 0.4,
    });
    expect(early).toBeLessThan(sameChapterLater);
    expect(sameChapterLater).toBeLessThan(nextChapter);
  });

  it('usa la página en PDF/CBZ', () => {
    expect(annotationPositionKey({ format: 'pdf', page: 3 })).toBeLessThan(
      annotationPositionKey({ format: 'pdf', page: 7 }),
    );
  });
});

describe('formatLocatorLabel', () => {
  it('muestra porcentaje en EPUB y página en PDF/CBZ', () => {
    expect(formatLocatorLabel({ format: 'epub', href: 'c1', progression: 0.734 }, 'es')).toBe(
      '73%',
    );
    expect(formatLocatorLabel({ format: 'cbz', page: 4 }, 'en')).toMatch(/4/);
  });

  it('en MD usa href, luego offset, luego un texto genérico', () => {
    expect(formatLocatorLabel({ format: 'md', href: '#intro' }, 'es')).toBe('#intro');
    expect(formatLocatorLabel({ format: 'md', offset: 45 }, 'es')).toMatch(/45/);
    expect(formatLocatorLabel({ format: 'md' }, 'es')).toBe('Markdown');
  });
});
