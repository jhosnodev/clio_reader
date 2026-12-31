import { describe, expect, it } from 'vitest';
import type { ReaderLocator } from '@clio-reader/domain';
import { buildResumeScript } from '../src/reader/resume';

describe('buildResumeScript', () => {
  it.each(['pdf', 'cbz'] as const)('en %s la anotación manda sobre el progreso', (format) => {
    const saved: ReaderLocator = { format, page: 2, scrollY: 10 };
    const target = JSON.stringify({ format, page: 7, scrollY: 40 });
    expect(buildResumeScript(target, saved)).toContain('window.__goToPage(7, 40)');
  });

  it('sin anotación reanuda en la página guardada', () => {
    expect(buildResumeScript(undefined, { format: 'pdf', page: 2 })).toContain(
      'window.__goToPage(2, null)',
    );
  });

  it('con una anotación ilegible usa el progreso guardado', () => {
    expect(buildResumeScript('no es json', { format: 'pdf', page: 2 })).toContain(
      'window.__goToPage(2, null)',
    );
  });

  it('en EPUB va al capítulo de la anotación', () => {
    const target = JSON.stringify({
      format: 'epub',
      href: 'c3.xhtml',
      positionOrder: 3,
      scrollRatio: 0.5,
    });
    const script = buildResumeScript(target, {
      format: 'epub',
      href: 'c1.xhtml',
      positionOrder: 1,
    });
    expect(script).toContain(`window.__goToChapter(3, 0.5, ${JSON.stringify(target)})`);
  });

  it('sin anotación ni progreso no navega', () => {
    expect(buildResumeScript()).toBe('');
  });
});
