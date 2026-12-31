export type { FilterOptions, SortField, SortOrder, SortOptions } from './annotation-filter.js';
export type { AnnotationExportData } from './annotation-export.js';
export type { CreateBookmarkOptions, ListBookmarksOptions } from './bookmark-manager.js';
export type { CreateNoteOptions, ListNotesOptions } from './note-manager.js';
export type { CreateHighlightOptions } from './highlight-manager.js';
export type { HighlightColorKey } from './highlight-colors.js';

export {
  AnnotationValidationError,
  AnnotationNotFoundError,
  DuplicateLocatorError,
} from './errors.js';

export {
  validateBookmarkInput,
  validateBookmark,
  validateNoteInput,
  validateNote,
  validateHighlightInput,
  validateHighlight,
  validateBookmarkForExport,
  validateNoteForExport,
  validateHighlightForExport,
  throwIfInvalid,
} from './annotation-validator.js';

export {
  HIGHLIGHT_COLOR_KEYS,
  HIGHLIGHT_COLORS,
  isHighlightColor,
  highlightColorKey,
  highlightRegistryName,
} from './highlight-colors.js';

export {
  filterByDateRange,
  sortByDate,
  sortByPosition,
  sortByLabel,
  applyFilter,
  applySort,
} from './annotation-filter.js';

export {
  createBookmarkManaged,
  listBookmarksManaged,
  removeBookmarkManaged,
  getBookmarkById,
  hasBookmarkAtLocator,
  locatorsEqual,
} from './bookmark-manager.js';

export {
  createBookNoteManaged,
  createNoteManaged,
  listNotesManaged,
  updateNoteManaged,
  removeNoteManaged,
  searchNotes,
  hasNoteAtLocator,
} from './note-manager.js';

export {
  createHighlightManaged,
  listHighlightsManaged,
  removeHighlightManaged,
} from './highlight-manager.js';

export { exportAnnotations, importAnnotations } from './annotation-export.js';
export {
  DEFAULT_ANNOTATION_MARKDOWN_LABELS,
  exportAnnotationsToMarkdown,
  importAnnotationsFromMarkdown,
  readAnnotationMarkdownMeta,
} from './annotation-markdown.js';
export {
  importAnnotationsMarkdownFile,
  resolveImportTargetBook,
} from './annotation-markdown-import.js';
export type {
  AnnotationsImportRepository,
  ImportAnnotationsOutcome,
  ImportTargetBook,
} from './annotation-markdown-import.js';
export type {
  AnnotationMarkdownExportOptions,
  AnnotationMarkdownLabels,
  AnnotationMarkdownImportResult,
  AnnotationMarkdownMeta,
} from './annotation-markdown.js';
export { annotationPositionKey, formatLocatorLabel } from './annotation-position.js';
export { CLIO_PROTOCOL, findClioLink, obsidianLink, parseClioLink } from './deep-link.js';
export type { AnnotationLink } from './deep-link.js';
