import {
  getResumePageScroll,
  getResumePositionOrder,
  getResumeScrollRatio,
  parseLocator,
} from '@clio-reader/reader-core';
import type { ReaderLocator } from '@clio-reader/domain';

/** Script que lleva el lector a una anotación o, si no la hay, al progreso guardado. */
export function buildResumeScript(target?: string, savedLocator?: ReaderLocator): string {
  const targetLocator = parseLocator(target) ?? undefined;
  const resumeLocator = targetLocator ?? savedLocator;
  const order = getResumePositionOrder(targetLocator, savedLocator);

  if (typeof order === 'number') {
    const ratio = getResumeScrollRatio(resumeLocator) ?? null;
    return `if (window.__goToChapter) { window.__goToChapter(${order}, ${JSON.stringify(ratio)}, ${JSON.stringify(target ?? null)}); }`;
  }
  if (resumeLocator?.format === 'pdf' || resumeLocator?.format === 'cbz') {
    const scrollY = getResumePageScroll(resumeLocator) ?? null;
    return `if (window.__goToPage) { window.__goToPage(${resumeLocator.page}, ${JSON.stringify(scrollY)}); }`;
  }
  return '';
}
