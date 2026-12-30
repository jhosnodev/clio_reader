import type { Locale } from './locale.js';
import { translate } from './translate.js';

export interface AnnotationMarkdownLabelTexts {
  readonly heading: (title: string) => string;
  readonly general: string;
  readonly chapter: (number: number) => string;
  readonly page: (number: number) => string;
  readonly unplaced: string;
  readonly highlight: string;
  readonly note: string;
  readonly bookmark: string;
}

/** Textos del Markdown de anotaciones exportado, en el idioma dado. */
export function annotationMarkdownLabels(locale: Locale): AnnotationMarkdownLabelTexts {
  return {
    heading: (title: string) => translate(locale, 'export.md.heading', { title }),
    general: translate(locale, 'export.md.general'),
    chapter: (number: number) => translate(locale, 'export.md.chapter', { number }),
    page: (number: number) => translate(locale, 'export.md.page', { number }),
    unplaced: translate(locale, 'export.md.unplaced'),
    highlight: translate(locale, 'export.md.highlight'),
    note: translate(locale, 'export.md.note'),
    bookmark: translate(locale, 'export.md.bookmark'),
  };
}
