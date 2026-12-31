/**
 * LibraryView.tsx — Biblioteca de libros
 * Diseño: Códice (marco de cuerda, índice y pixel art), teñido por la paleta activa
 * Tipos: Jacquard 24 + Jersey 15
 */

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import type {
  Book,
  Bookmark,
  Note,
  Highlight,
  ReaderLocator,
  ReadingStatus,
  Rank,
  ReadingProgress,
} from '@clio-reader/domain';
import { isBookNote } from '@clio-reader/domain';
import {
  collectionLanguages,
  countReadingBooks,
  filterBookCollection,
  getReadingStatus,
  recentlyAddedBooks,
  recentlyOpenedBooks,
  type CollectionFormatFilter,
  type CollectionSort,
  type LibraryRepository,
} from '@clio-reader/library';
import {
  createBookNoteManaged,
  updateNoteManaged,
  removeNoteManaged,
  removeHighlightManaged,
  exportAnnotations,
  exportAnnotationsToMarkdown,
  importAnnotationsMarkdownFile,
  annotationPositionKey,
  formatLocatorLabel,
} from '@clio-reader/annotations';
import { bridgeExtras } from '../bridges/bridge-singleton';
import { NotesExportDialog } from './NotesExportDialog';
import { FeedbackPanel } from './FeedbackPanel';
import { pixelCover } from '../covers';
import { AboutView } from './codex/AboutView';
import { CodexHeader, type ViewId } from './codex/CodexHeader';
import { CodexHome, Greeting, ProgressBar, STATUS_MARKS } from './codex/CodexHome';
import { ImportMenu } from './codex/ImportMenu';
import { MuseDrawer, MuseRibbon } from './codex/MuseDrawer';
import type { ImportNotice, ImportProgress } from '../App';
import { useT } from '../i18n';
import { GeneralNotesSection, OpenInObsidianIcon } from './GeneralNotesSection';
import {
  annotationMarkdownLabels,
  formatDate,
  formatRelativeDate,
  type MessageKey,
  type Locale,
} from '@clio-reader/i18n';

/* ==========================================================================
   Fechas
   ========================================================================== */

function fmtDate(ts: number, locale: Locale): string {
  return formatDate(ts, locale);
}
function relDate(ts: number, locale: Locale): string {
  return formatRelativeDate(ts, locale);
}

/* ==========================================================================
   Props
   ========================================================================== */

interface LibraryViewProps {
  readonly books: readonly Book[];
  readonly theme: 'dark' | 'light';
  readonly paletteId: string;
  readonly repository: LibraryRepository;
  readonly importProgress: ImportProgress | null;
  readonly importNotice: ImportNotice | null;
  readonly onDismissImportNotice: () => void;
  readonly locale: Locale;
  readonly onToggleTheme: () => void;
  readonly onSetPalette: (id: string) => void;
  readonly onSetLocale: (locale: Locale) => void;
  readonly onOpenBook: (book: Book, initialLocator?: string) => void;
  readonly onImportBook: () => void;
  readonly onImportFiles: () => void;
  readonly onImportFolder: () => void;
  readonly onRemoveBook: (bookId: string, bookTitle: string) => void;
  readonly onLoadBooks: () => void;
}

/* ==========================================================================
   Componente principal
   ========================================================================== */

export function LibraryView({
  books,
  theme,
  paletteId,
  repository,
  importProgress,
  importNotice,
  onDismissImportNotice,
  locale,
  onToggleTheme,
  onSetPalette,
  onSetLocale,
  onOpenBook,
  onImportFiles,
  onImportFolder,
  onRemoveBook,
  onLoadBooks,
}: LibraryViewProps): JSX.Element {
  const { t } = useT();
  const [activeView, setActiveView] = useState<ViewId>('home');
  const [colStatusFilter, setColStatusFilter] = useState<'all' | ReadingStatus>('all');
  const [colFormatFilter, setColFormatFilter] = useState<string>('all');
  const [colLanguageFilter, setColLanguageFilter] = useState<string>('all');
  const [colSort, setColSort] = useState<string>('title');
  const [colQuery, setColQuery] = useState('');
  const [museOpen, setMuseOpen] = useState(false);
  const [progressMap, setProgressMap] = useState<Map<string, ReadingProgress>>(new Map());
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  useEffect(() => {
    onLoadBooks();
  }, [onLoadBooks]);

  // Load progress for all books
  useEffect(() => {
    const loadProgress = async () => {
      try {
        const allProgress = await repository.listAllProgress();
        const map = new Map<string, ReadingProgress>();
        for (const progress of allProgress) {
          map.set(progress.bookId, progress);
        }
        setProgressMap(map);
      } catch (err) {
        console.error('Error cargando progreso:', err);
      }
    };
    loadProgress();
  }, [books, repository]);

  const handleSaveRank = useCallback(
    async (bookId: string, rank: Rank) => {
      const book = books.find((b) => b.id === bookId);
      if (!book) return;
      await repository.upsertBook({ ...book, rank });
      onLoadBooks();
    },
    [books, repository, onLoadBooks],
  );

  const recentBooks = useMemo(() => recentlyOpenedBooks(books), [books]);
  const addedBooks = useMemo(() => recentlyAddedBooks(books), [books]);
  const availableLanguages = useMemo(() => collectionLanguages(books), [books]);

  const colList = useMemo(
    () =>
      filterBookCollection(books, {
        status: colStatusFilter,
        format: colFormatFilter as CollectionFormatFilter,
        language: colLanguageFilter,
        query: colQuery,
        sort: colSort as CollectionSort,
      }),
    [books, colStatusFilter, colFormatFilter, colLanguageFilter, colQuery, colSort],
  );

  const readingCount = countReadingBooks(books);

  const handleQueryChange = (query: string): void => {
    if (activeView !== 'collection') {
      setColStatusFilter('all');
      setColFormatFilter('all');
      setColLanguageFilter('all');
      setActiveView('collection');
    }
    setColQuery(query);
  };

  const closeMuse = useCallback(() => setMuseOpen(false), []);

  return (
    <div className="app" data-app-theme={theme}>
      <div className="cx-stage">
        <div className="cx-frame cx-cord">
          <CodexHeader
            active={activeView}
            theme={theme}
            paletteId={paletteId}
            locale={locale}
            query={colQuery}
            onQueryChange={handleQueryChange}
            onChange={setActiveView}
            onToggleTheme={onToggleTheme}
            onSetPalette={onSetPalette}
            onSetLocale={onSetLocale}
            onOpenFeedback={() => setFeedbackOpen(true)}
            onImportFiles={onImportFiles}
            onImportFolder={onImportFolder}
          />
          <main key={activeView} style={S.stage}>
            {importNotice && (
              <ImportNoticeBanner notice={importNotice} onDismiss={onDismissImportNotice} />
            )}
            {importProgress && <ImportProgressBar progress={importProgress} />}
            {activeView === 'home' &&
              (books.length === 0 ? (
                <>
                  <Greeting />
                  <EmptyState onImportFiles={onImportFiles} onImportFolder={onImportFolder} />
                </>
              ) : (
                <CodexHome
                  bookCount={books.length}
                  recentBooks={recentBooks}
                  addedBooks={addedBooks}
                  readingCount={readingCount}
                  progressMap={progressMap}
                  onOpen={onOpenBook}
                  onSeeCollection={() => setActiveView('collection')}
                  onSeeAbout={() => setActiveView('about')}
                />
              ))}
            {activeView === 'collection' && (
              <CollectionView
                books={colList}
                totalCount={books.length}
                readingCount={readingCount}
                statusFilter={colStatusFilter}
                formatFilter={colFormatFilter}
                languageFilter={colLanguageFilter}
                sort={colSort}
                availableLanguages={availableLanguages}
                progressMap={progressMap}
                onStatusFilterChange={setColStatusFilter}
                onFormatFilterChange={setColFormatFilter}
                onLanguageFilterChange={setColLanguageFilter}
                onSortChange={setColSort}
                onOpen={onOpenBook}
                onRemove={onRemoveBook}
                onSaveRank={handleSaveRank}
              />
            )}
            {activeView === 'bookmarks' && (
              <BookmarksView books={books} repository={repository} onOpen={onOpenBook} />
            )}
            {activeView === 'notes' && (
              <NotesView books={books} repository={repository} onOpen={onOpenBook} />
            )}
            {activeView === 'about' && (
              <>
                <PageHead title={t('about.title')} />
                <AboutView />
              </>
            )}
          </main>
        </div>
        {activeView === 'home' && <MuseRibbon onOpen={() => setMuseOpen(true)} />}
        {museOpen && <MuseDrawer onClose={closeMuse} />}
      </div>
      <FeedbackPanel open={feedbackOpen} area="library" onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}

function PageHead({
  title,
  subtitle,
}: {
  readonly title: string;
  readonly subtitle?: string;
}): JSX.Element {
  return (
    <header style={S.topbar}>
      <div style={S.headRow}>
        <h1 style={S.h1}>{title}</h1>
        <div className="cx-divider" aria-hidden="true" />
      </div>
      {subtitle && <div style={S.sub}>{subtitle}</div>}
    </header>
  );
}

function ImportProgressBar({ progress }: { readonly progress: ImportProgress }): JSX.Element {
  const { t, tp } = useT();
  const done = progress.imported + progress.skipped;
  return (
    <div style={S.importProgress} role="status">
      <ProgressBar percent={Math.round((done / progress.total) * 100)} />
      <div style={S.importProgressText}>
        {t('library.import.progress', { current: progress.current, done, total: progress.total })}
        {progress.skipped > 0 && ` ${tp('library.import.skipped', progress.skipped)}`}
      </div>
    </div>
  );
}

/* ==========================================================================
   Collection View
   ========================================================================== */

type FilterOption = { key: string; labelKey: MessageKey } | { key: string; label: string };

function filterLabel(option: FilterOption, t: (key: MessageKey) => string): string {
  return 'labelKey' in option ? t(option.labelKey) : option.label;
}

const STATUS_FILTERS: { key: 'all' | ReadingStatus; labelKey: MessageKey }[] = [
  { key: 'all', labelKey: 'library.filter.all' },
  { key: 'reading', labelKey: 'library.status.reading' },
  { key: 'unread', labelKey: 'library.status.unread' },
  { key: 'opened', labelKey: 'library.filter.read' },
];

const FORMAT_FILTERS: FilterOption[] = [
  { key: 'all', labelKey: 'library.filter.all' },
  { key: 'epub', label: 'EPUB' },
  { key: 'pdf', label: 'PDF' },
  { key: 'cbz', label: 'CBZ' },
  { key: 'md', label: 'MD' },
];

const SORT_OPTIONS: FilterOption[] = [
  { key: 'title', labelKey: 'library.sort.title' },
  { key: 'author', labelKey: 'library.sort.author' },
  { key: 'language', labelKey: 'library.sort.language' },
  { key: 'status', labelKey: 'library.sort.status' },
];

function CollectionView({
  books,
  totalCount,
  readingCount,
  statusFilter,
  formatFilter,
  languageFilter,
  sort,
  availableLanguages,
  progressMap,
  onStatusFilterChange,
  onFormatFilterChange,
  onLanguageFilterChange,
  onSortChange,
  onOpen,
  onRemove,
  onSaveRank,
}: {
  books: readonly Book[];
  totalCount: number;
  readingCount: number;
  statusFilter: 'all' | ReadingStatus;
  formatFilter: string;
  languageFilter: string;
  sort: string;
  availableLanguages: readonly string[];
  progressMap: Map<string, ReadingProgress>;
  onStatusFilterChange: (f: 'all' | ReadingStatus) => void;
  onFormatFilterChange: (f: string) => void;
  onLanguageFilterChange: (f: string) => void;
  onSortChange: (s: string) => void;
  onOpen: (b: Book) => void;
  onRemove: (id: string, title: string) => void;
  onSaveRank: (bookId: string, rank: Rank) => void;
}): JSX.Element {
  const { t } = useT();
  return (
    <div>
      <PageHead
        title={t('library.collection.title')}
        subtitle={t('library.collection.subtitle', { total: totalCount, reading: readingCount })}
      />

      {/* Fila 1: chips de estado */}
      <div style={S.chips}>
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key}
            style={{ ...S.chip, ...(statusFilter === f.key ? S.chipActive : {}) }}
            onClick={() => onStatusFilterChange(f.key)}
          >
            {t(f.labelKey)}
          </button>
        ))}
      </div>

      {/* Fila 2: filtros de formato + idioma + orden */}
      <div style={S.filterRow}>
        <div style={S.filterGroup}>
          <span style={S.filterLabel}>{t('library.filter.format')}</span>
          <div style={S.chipsSmall}>
            {FORMAT_FILTERS.map((f) => (
              <button
                key={f.key}
                style={{ ...S.chipSm, ...(formatFilter === f.key ? S.chipSmActive : {}) }}
                onClick={() => onFormatFilterChange(f.key)}
              >
                {filterLabel(f, t)}
              </button>
            ))}
          </div>
        </div>

        {availableLanguages.length > 0 && (
          <div style={S.filterGroup}>
            <span style={S.filterLabel}>{t('library.filter.language')}</span>
            <select
              style={S.select}
              value={languageFilter}
              onChange={(e) => onLanguageFilterChange(e.target.value)}
            >
              <option value="all">{t('library.filter.all')}</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={S.filterGroup}>
          <span style={S.filterLabel}>{t('library.filter.sortBy')}</span>
          <select style={S.select} value={sort} onChange={(e) => onSortChange(e.target.value)}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {filterLabel(o, t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {books.length === 0 ? (
        <div style={S.emptyCol}>
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--tx-faint)"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M9 9l6 6M15 9l-6 6" />
          </svg>
          <h3 style={S.emptyTitle}>{t('library.empty.results')}</h3>
          <p style={S.emptyHint}>{t('library.empty.resultsHint')}</p>
        </div>
      ) : (
        <div style={S.grid}>
          {books.map((b) => (
            <BookCard
              key={b.id}
              book={b}
              progress={progressMap.get(b.id)}
              onOpen={onOpen}
              onRemove={onRemove}
              onSaveRank={onSaveRank}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   Bookmarks View
   ========================================================================== */

function BookmarksView({
  books,
  repository,
  onOpen,
}: {
  books: readonly Book[];
  repository: LibraryRepository;
  onOpen: (book: Book, initialLocator?: string) => void;
}): JSX.Element {
  const { t, locale, tp } = useT();
  const [bookmarks, setBookmarks] = useState<(Bookmark & { bookTitle?: string })[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadBookmarks = async () => {
      try {
        const allBookmarks = await repository.listAllBookmarks();
        const bookmarksWithTitle = allBookmarks.map((b) => {
          const title = books.find((book) => book.id === b.bookId)?.title;
          return { ...b, ...(title !== undefined ? { bookTitle: title } : {}) };
        });
        setBookmarks(bookmarksWithTitle.sort((a, b) => b.createdAt - a.createdAt));
      } catch (err) {
        console.error('Error cargando marcadores:', err);
      } finally {
        setLoading(false);
      }
    };
    loadBookmarks();
  }, [repository, books]);

  const handleDelete = useCallback(
    async (bookmarkId: string) => {
      try {
        await repository.removeBookmark(bookmarkId);
        setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
      } catch (err) {
        console.error('Error eliminando marcador:', err);
      }
    },
    [repository],
  );

  const handleOpenBook = useCallback(
    (bookId: string, locator: ReaderLocator) => {
      const book = books.find((b) => b.id === bookId);
      if (book) onOpen(book, JSON.stringify(locator));
    },
    [books, onOpen],
  );

  if (loading) {
    return (
      <div>
        <PageHead title={t('library.bookmarks.title')} subtitle={t('library.bookmarks.subtitle')} />
        <div style={S.emptyBookmarks}>
          <div style={{ ...S.spinner, width: 24, height: 24 }} aria-hidden="true" />
          <p style={S.emptyHint}>{t('library.bookmarks.loading')}</p>
        </div>
      </div>
    );
  }

  if (bookmarks.length === 0) {
    return (
      <div>
        <PageHead title={t('library.bookmarks.title')} subtitle={t('library.bookmarks.subtitle')} />
        <div style={S.emptyBookmarks}>
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--tx-faint)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 4h12v16l-6-4-6 4z" />
          </svg>
          <h3 style={S.emptyTitle}>{t('library.bookmarks.empty')}</h3>
          <p style={S.emptyHint}>{t('library.bookmarks.emptyHint')}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead
        title={t('library.bookmarks.title')}
        subtitle={tp('library.bookmarks.count', bookmarks.length)}
      />
      <div style={S.bookmarksList}>
        {bookmarks.map((bookmark) => (
          <div key={bookmark.id} style={S.bookmarkItem}>
            <div
              style={S.bookmarkContent}
              onClick={() => handleOpenBook(bookmark.bookId, bookmark.locator)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleOpenBook(bookmark.bookId, bookmark.locator);
              }}
              role="button"
              tabIndex={0}
            >
              <div style={S.bookmarkIcon}>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="var(--cx-accent)"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 4h12v16l-6-4-6 4z" />
                </svg>
              </div>
              <div style={S.bookmarkInfo}>
                <div style={S.bookmarkTitle}>{bookmark.bookTitle}</div>
                <div style={S.bookmarkMeta}>
                  {bookmark.label && <span>{bookmark.label}</span>}
                  {bookmark.label && <span style={S.bookmarkDot}>·</span>}
                  <span>{formatLocatorLabel(bookmark.locator, locale)}</span>
                  <span style={S.bookmarkDot}>·</span>
                  <span>{fmtDate(bookmark.createdAt, locale)}</span>
                </div>
              </div>
            </div>
            <button
              style={S.bookmarkDelete}
              onClick={() => handleDelete(bookmark.id)}
              aria-label={t('library.bookmarks.delete', {
                title: bookmark.bookTitle ?? t('library.unknownBook'),
              })}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 6h18" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   Notes View
   ========================================================================== */

type NotesSort = 'date-desc' | 'date-asc' | 'position';

function ImportNoticeBanner({
  notice,
  onDismiss,
}: {
  readonly notice: ImportNotice;
  readonly onDismiss: () => void;
}): JSX.Element {
  const { t, tp } = useT();
  const names = notice.unreadable.map((name) => `“${name}”`).join(', ');
  return (
    <div style={{ ...S.notesNotice, ...NOTICE_KINDS.error }} role="alert">
      <span>{tp('library.import.unreadable', notice.unreadable.length, { names })}</span>
      <button style={S.notesNoticeClose} onClick={onDismiss} aria-label={t('library.notice.close')}>
        ×
      </button>
    </div>
  );
}

type AnnotationItemKind = 'note' | 'highlight';

const NOTICE_KINDS: Record<'success' | 'warn' | 'error', React.CSSProperties> = {
  success: { borderColor: 'var(--verdigris)' },
  warn: { borderColor: 'var(--cx-accent)' },
  error: { borderColor: 'var(--rose)' },
};

interface AnnotationItem {
  readonly kind: AnnotationItemKind;
  readonly id: string;
  readonly bookId: string;
  readonly locator: ReaderLocator;
  readonly selectedText?: string;
  readonly body?: string;
  readonly color?: string;
  readonly createdAt: number;
}

function sortAnnotationItems(items: readonly AnnotationItem[], sort: NotesSort): AnnotationItem[] {
  const sorted = [...items];
  if (sort === 'position') {
    return sorted.sort(
      (a, b) => annotationPositionKey(a.locator) - annotationPositionKey(b.locator),
    );
  }
  const direction = sort === 'date-asc' ? 1 : -1;
  return sorted.sort((a, b) => direction * (a.createdAt - b.createdAt));
}

function NotesView({
  books,
  repository,
  onOpen,
}: {
  books: readonly Book[];
  repository: LibraryRepository;
  onOpen: (book: Book, initialLocator?: string) => void;
}): JSX.Element {
  const { t, locale, tp } = useT();
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [sort, setSort] = useState<NotesSort>('date-desc');
  const [notes, setNotes] = useState<readonly Note[]>([]);
  const [highlights, setHighlights] = useState<readonly Highlight[]>([]);
  const [loading, setLoading] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [obsidianEnabled, setObsidianEnabled] = useState(false);
  const [notice, setNotice] = useState<{
    readonly kind: 'success' | 'warn' | 'error';
    readonly message: string;
  } | null>(null);

  const bookTitle = useCallback(
    (bookId: string) => books.find((b) => b.id === bookId)?.title ?? t('library.unknownBook'),
    [books, t],
  );

  // Libro por defecto: el primero con notas o resaltados, o el primero de la biblioteca
  useEffect(() => {
    if (selectedBookId) return;
    let cancelled = false;
    const pick = async () => {
      let found = '';
      for (const b of books) {
        const [noteList, highlightList] = await Promise.all([
          repository.listNotes(b.id).catch(() => []),
          repository.listHighlights(b.id).catch(() => []),
        ]);
        if (noteList.length > 0 || highlightList.length > 0) {
          found = b.id;
          break;
        }
      }
      if (cancelled) return;
      setSelectedBookId(found || books[0]?.id || '');
    };
    pick();
    return () => {
      cancelled = true;
    };
  }, [books, repository, selectedBookId]);

  const loadNotes = useCallback(async () => {
    if (!selectedBookId) {
      setNotes([]);
      setHighlights([]);
      return;
    }
    setLoading(true);
    try {
      const [noteList, highlightList] = await Promise.all([
        repository.listNotes(selectedBookId).catch(() => []),
        repository.listHighlights(selectedBookId).catch(() => []),
      ]);
      setNotes(noteList);
      setHighlights(highlightList);
    } catch (err) {
      console.error('Error cargando anotaciones:', err);
      setNotes([]);
      setHighlights([]);
    } finally {
      setLoading(false);
    }
  }, [repository, selectedBookId]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId),
    [books, selectedBookId],
  );

  useEffect(() => {
    window.electronAPI.obsidian
      .getSettings()
      .then((settings) => setObsidianEnabled(settings.folder !== null))
      .catch((err) => console.error('Error leyendo los ajustes de Obsidian:', err));
  }, []);

  const handleOpenInObsidian = useCallback(
    async (bookId: string, annotationId: string) => {
      const opened = await window.electronAPI.obsidian
        .open(bookId, annotationId)
        .catch(() => false);
      if (!opened) setNotice({ kind: 'error', message: t('obsidian.openFailed') });
    },
    [t],
  );

  const handleExportAnnotations = useCallback(async () => {
    const book = books.find((b) => b.id === selectedBookId);
    if (!book) return;
    try {
      const data = await exportAnnotations(repository, book.id);
      const markdown = exportAnnotationsToMarkdown(data, {
        bookTitle: book.title,
        bookFormat: book.format,
        labels: annotationMarkdownLabels(locale),
        ...(book.fileHash ? { fileHash: book.fileHash } : {}),
      });
      const baseName = book.title.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '');
      const savedPath = await bridgeExtras.saveFile({
        defaultPath: `${baseName || 'anotaciones'}.md`,
        content: markdown,
      });
      if (savedPath) {
        setNotice({
          kind: 'success',
          message: t('library.export.success', { path: savedPath }),
        });
      }
    } catch (err) {
      console.error('Error exportando anotaciones:', err);
      setNotice({ kind: 'error', message: t('library.export.failed') });
    }
  }, [books, locale, repository, selectedBookId, t]);

  const handleImportAnnotations = useCallback(async () => {
    try {
      const file = await bridgeExtras.openFile({
        filters: [
          { name: 'Markdown', extensions: ['md', 'markdown'] },
          { name: t('library.import.allFiles'), extensions: ['*'] },
        ],
      });
      if (!file) return;

      const outcome = await importAnnotationsMarkdownFile(
        repository,
        books,
        selectedBookId,
        file.content,
      );
      if (outcome.status === 'invalid') {
        setNotice({ kind: 'error', message: t('library.import.invalidFile') });
        return;
      }
      const skipped =
        outcome.skipped > 0 ? ` ${tp('library.import.annotationsSkipped', outcome.skipped)}` : '';
      if (outcome.targetBookId !== selectedBookId) {
        setSelectedBookId(outcome.targetBookId);
      } else {
        await loadNotes();
      }
      if (outcome.status === 'empty') {
        setNotice({ kind: 'warn', message: t('library.import.emptyFile') + skipped });
      } else if (outcome.status === 'wrongBook') {
        setNotice({
          kind: 'warn',
          message:
            tp('library.import.wrongBook', outcome.total, { title: outcome.targetTitle }) + skipped,
        });
      } else if (outcome.status === 'otherBook') {
        setNotice({
          kind: 'success',
          message:
            tp('library.import.toOtherBook', outcome.total, { title: outcome.targetTitle }) +
            skipped,
        });
      } else {
        setNotice({
          kind: skipped ? 'warn' : 'success',
          message: tp('library.import.toThisBook', outcome.total) + skipped,
        });
      }
    } catch (err) {
      console.error('Error importando anotaciones:', err);
      setNotice({ kind: 'error', message: t('library.import.failed') });
    }
  }, [books, loadNotes, repository, selectedBookId, t, tp]);

  const items = useMemo<AnnotationItem[]>(() => {
    const noteItems: AnnotationItem[] = notes
      .filter((n) => !isBookNote(n))
      .map((n) => ({
        kind: 'note',
        id: n.id,
        bookId: n.bookId,
        locator: n.locator,
        body: n.body,
        createdAt: n.createdAt,
        ...(n.selectedText !== undefined ? { selectedText: n.selectedText } : {}),
      }));
    const highlightItems: AnnotationItem[] = highlights.map((h) => ({
      kind: 'highlight',
      id: h.id,
      bookId: h.bookId,
      locator: h.locatorStart,
      color: h.color,
      createdAt: h.createdAt,
      ...(h.selectedText !== undefined ? { selectedText: h.selectedText } : {}),
    }));
    return sortAnnotationItems([...noteItems, ...highlightItems], sort);
  }, [notes, highlights, sort]);

  const generalNotes = useMemo(() => notes.filter((n) => isBookNote(n)), [notes]);

  const handleCreateGeneralNote = useCallback(
    async (body: string): Promise<boolean> => {
      const book = books.find((b) => b.id === selectedBookId);
      if (!book) return false;
      try {
        const note = await createBookNoteManaged(repository, book.id, book.format, body);
        setNotes((prev) => [...prev, note]);
        return true;
      } catch (err) {
        console.error('Error guardando nota general:', err);
        setNotice({ kind: 'error', message: t('library.notes.general.saveFailed') });
        return false;
      }
    },
    [books, repository, selectedBookId, t],
  );

  const handleUpdateGeneralNote = useCallback(
    async (noteId: string, body: string): Promise<boolean> => {
      try {
        const note = await updateNoteManaged(repository, noteId, selectedBookId, body);
        setNotes((prev) => prev.map((n) => (n.id === noteId ? note : n)));
        return true;
      } catch (err) {
        console.error('Error actualizando nota general:', err);
        setNotice({ kind: 'error', message: t('library.notes.general.saveFailed') });
        return false;
      }
    },
    [repository, selectedBookId, t],
  );

  const handleDeleteGeneralNote = useCallback(
    async (noteId: string): Promise<void> => {
      try {
        await removeNoteManaged(repository, noteId, selectedBookId);
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
      } catch (err) {
        console.error('Error eliminando nota general:', err);
        setNotice({ kind: 'error', message: t('library.notes.general.deleteFailed') });
      }
    },
    [repository, selectedBookId, t],
  );

  const handleDeleteItem = useCallback(
    async (item: AnnotationItem) => {
      try {
        if (item.kind === 'note') {
          await removeNoteManaged(repository, item.id, selectedBookId);
          setNotes((prev) => prev.filter((n) => n.id !== item.id));
        } else {
          await removeHighlightManaged(repository, item.id, selectedBookId);
          setHighlights((prev) => prev.filter((h) => h.id !== item.id));
        }
      } catch (err) {
        console.error('Error eliminando anotación:', err);
      }
    },
    [repository, selectedBookId],
  );

  const handleOpenBook = useCallback(
    (bookId: string, locator?: string) => {
      const book = books.find((b) => b.id === bookId);
      if (book) onOpen(book, locator);
    },
    [books, onOpen],
  );

  const bookOptions = useMemo(
    () => [...books].sort((a, b) => a.title.localeCompare(b.title, 'es')),
    [books],
  );

  if (books.length === 0) {
    return (
      <div>
        <PageHead title={t('library.notes.title')} subtitle={t('library.notes.subtitle')} />
        <div style={S.emptyBookmarks}>
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--tx-faint)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 5h16v11l-4 4H4z" />
            <path d="M16 20v-4h4" />
            <path d="M8 9h8M8 13h5" />
          </svg>
          <h3 style={S.emptyTitle}>{t('library.notes.emptyBooks')}</h3>
          <p style={S.emptyHint}>{t('library.notes.emptyBooksHint')}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead
        title={t('library.notes.titleFull')}
        subtitle={t('library.notes.summary', {
          notes: tp('library.notes.count', notes.length),
          highlights: tp('library.highlights.count', highlights.length),
          book: bookTitle(selectedBookId),
        })}
      />

      <div style={S.notesToolbar}>
        <select
          style={S.notesSelect}
          value={selectedBookId}
          onChange={(e) => setSelectedBookId(e.target.value)}
          aria-label={t('library.notes.filterByBook')}
        >
          {bookOptions.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
        <select
          style={S.notesSelect}
          value={sort}
          onChange={(e) => setSort(e.target.value as NotesSort)}
          aria-label={t('library.notes.sort')}
        >
          <option value="date-desc">{t('library.notes.sortNewest')}</option>
          <option value="date-asc">{t('library.notes.sortOldest')}</option>
          <option value="position">{t('library.notes.sortPosition')}</option>
        </select>
        <div style={{ flex: 1 }} />
        <button
          style={S.notesActionBtn}
          onClick={() => setShowExportDialog(true)}
          aria-label={t('library.notes.exportImportAria')}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v12" />
            <path d="M7 10l5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
          {t('library.notes.exportImport')}
        </button>
      </div>

      {notice && (
        <div style={{ ...S.notesNotice, ...NOTICE_KINDS[notice.kind] }} role="status">
          <span>{notice.message}</span>
          <button
            style={S.notesNoticeClose}
            onClick={() => setNotice(null)}
            aria-label={t('library.notice.close')}
          >
            ×
          </button>
        </div>
      )}

      {!loading && selectedBook && (
        <GeneralNotesSection
          notes={generalNotes}
          onCreate={handleCreateGeneralNote}
          onUpdate={handleUpdateGeneralNote}
          onDelete={handleDeleteGeneralNote}
          onOpenInObsidian={
            obsidianEnabled
              ? (noteId) => void handleOpenInObsidian(selectedBook.id, noteId)
              : undefined
          }
        />
      )}

      {loading ? (
        <div style={S.emptyBookmarks}>
          <div style={{ ...S.spinner, width: 24, height: 24 }} aria-hidden="true" />
          <p style={S.emptyHint}>{t('library.notes.loading')}</p>
        </div>
      ) : items.length === 0 && generalNotes.length > 0 ? null : items.length === 0 ? (
        <div style={S.emptyBookmarks}>
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--tx-faint)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 5h16v11l-4 4H4z" />
            <path d="M16 20v-4h4" />
            <path d="M8 9h8M8 13h5" />
          </svg>
          <h3 style={S.emptyTitle}>{t('library.notes.empty')}</h3>
          <p style={S.emptyHint}>{t('library.notes.emptyHint')}</p>
        </div>
      ) : (
        <div style={S.bookmarksList}>
          {items.map((item) => (
            <div key={`${item.kind}-${item.id}`} style={S.bookmarkItem}>
              <div
                style={S.bookmarkContent}
                onClick={() => handleOpenBook(item.bookId, JSON.stringify(item.locator))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleOpenBook(item.bookId, JSON.stringify(item.locator));
                }}
                role="button"
                tabIndex={0}
              >
                {item.kind === 'highlight' ? (
                  <div
                    style={{ ...S.highlightSwatch, background: item.color }}
                    aria-label={t('library.notes.highlightColor', { color: item.color ?? '' })}
                  />
                ) : (
                  <div style={S.bookmarkIcon}>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--cx-accent)"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 5h16v11l-4 4H4z" />
                      <path d="M16 20v-4h4" />
                      <path d="M8 9h8M8 13h5" />
                    </svg>
                  </div>
                )}
                <div style={S.bookmarkInfo}>
                  {item.selectedText && <div style={S.noteQuote}>“{item.selectedText}”</div>}
                  {item.kind === 'note' ? (
                    <div style={S.noteBody}>{item.body}</div>
                  ) : (
                    <div style={S.highlightLabel}>{t('library.notes.highlightLabel')}</div>
                  )}
                  <div style={S.bookmarkMeta}>
                    <span>{bookTitle(item.bookId)}</span>
                    <span style={S.bookmarkDot}>·</span>
                    <span>{formatLocatorLabel(item.locator, locale)}</span>
                    <span style={S.bookmarkDot}>·</span>
                    <span>{fmtDate(item.createdAt, locale)}</span>
                  </div>
                </div>
              </div>
              {obsidianEnabled && (
                <button
                  style={S.bookmarkDelete}
                  onClick={() => void handleOpenInObsidian(item.bookId, item.id)}
                  aria-label={t('obsidian.open')}
                  title={t('obsidian.open')}
                >
                  <OpenInObsidianIcon />
                </button>
              )}
              <button
                style={S.bookmarkDelete}
                onClick={() => handleDeleteItem(item)}
                aria-label={
                  item.kind === 'note'
                    ? t('library.notes.deleteNote')
                    : t('library.notes.deleteHighlight')
                }
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 6h18" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      <NotesExportDialog
        open={showExportDialog}
        bookTitle={selectedBook?.title ?? ''}
        onClose={() => setShowExportDialog(false)}
        onExportMarkdown={handleExportAnnotations}
        onImportMarkdown={handleImportAnnotations}
        onObsidianChange={(settings) => setObsidianEnabled(settings.folder !== null)}
      />
    </div>
  );
}

/* ==========================================================================
   Subcomponentes compartidos
   ========================================================================== */

function EmptyState({
  onImportFiles,
  onImportFolder,
}: {
  readonly onImportFiles: () => void;
  readonly onImportFolder: () => void;
}): JSX.Element {
  const { t } = useT();
  return (
    <div style={S.empty}>
      <svg
        width="40"
        height="40"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--tx-faint)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      </svg>
      <h3 style={S.emptyTitle}>{t('library.notes.emptyBooks')}</h3>
      <p style={S.emptyHint}>{t('library.notes.emptyBooksHint')}</p>
      <ImportMenu
        label={t('library.import.book')}
        onImportFiles={onImportFiles}
        onImportFolder={onImportFolder}
      />
    </div>
  );
}

/* ==========================================================================
   BookCard
   ========================================================================== */

interface BookCardProps {
  readonly book: Book;
  readonly progress?: ReadingProgress | undefined;
  readonly onOpen: (book: Book) => void;
  readonly onRemove: (bookId: string, bookTitle: string) => void;
  readonly onSaveRank: (bookId: string, rank: Rank) => void;
}

function BookCard({ book, progress, onOpen, onRemove, onSaveRank }: BookCardProps): JSX.Element {
  const { t, locale, tp } = useT();
  const [hovered, setHovered] = useState(false);
  const [hoverRank, setHoverRank] = useState<number | null>(null);
  const isMissing = book.status === 'missing';
  const status = getReadingStatus(book);
  const progressPercent = progress ? Math.round(progress.percent * 100) : 0;

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(book);
    }
  };
  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    onRemove(book.id, book.title);
  };

  const handleRankClick = (e: React.MouseEvent, rank: number) => {
    e.stopPropagation();
    onSaveRank(book.id, rank as Rank);
  };

  const handleRankKeyDown = (e: React.KeyboardEvent) => {
    const current = book.rank ?? 0;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const next = Math.min(5, current + 0.5);
      onSaveRank(book.id, next as Rank);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      const prev = Math.max(0, current - 0.5);
      onSaveRank(book.id, prev as Rank);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      onSaveRank(book.id, 0 as Rank);
    }
  };

  const handleClearRank = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSaveRank(book.id, 0 as Rank);
  };

  const handleStarMouseMove = (e: React.MouseEvent, starIndex: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const isLeftHalf = x < rect.width / 2;
    setHoverRank(isLeftHalf ? starIndex - 0.5 : starIndex);
  };

  const gradientId = `halfStar-${book.id}`;
  const currentRank = book.rank ?? 0;

  return (
    <div
      style={{
        ...S.card,
        opacity: isMissing ? 0.5 : 1,
      }}
      onClick={() => onOpen(book)}
      onKeyDown={handleKey}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="button"
      tabIndex={0}
      aria-label={t('library.card.open', { title: book.title })}
    >
      <div
        style={{
          ...S.cover,
          boxShadow: hovered ? '0 0 0 4px var(--cx-accent)' : '0 0 0 2px var(--ink-600)',
        }}
      >
        <img
          className={book.coverImage ? undefined : 'cx-pixel'}
          src={book.coverImage ?? pixelCover(book.id)}
          alt=""
          style={S.coverImg}
        />
      </div>
      <div style={S.cardBody}>
        <div style={{ color: status === 'reading' ? 'var(--cx-accent)' : 'var(--tx)' }}>
          <span aria-hidden="true">{STATUS_MARKS[status].glyph} </span>
          {t(STATUS_MARKS[status].key)} · {book.format.toUpperCase()}
        </div>
        <div style={S.cardTitle}>{book.title}</div>
        {book.author && <div style={S.cardAuthor}>{book.author}</div>}
        <div style={S.cardMeta}>
          {book.lastOpenedAt ? (
            <>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ opacity: 0.75 }}
              >
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                <circle cx="12" cy="12" r="2.5" />
              </svg>
              {t('library.card.viewed', { when: relDate(book.lastOpenedAt, locale) })}
            </>
          ) : (
            <>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ opacity: 0.75 }}
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              {t('library.card.added', { when: relDate(book.addedAt, locale) })}
            </>
          )}
        </div>
        {progressPercent > 0 && <ProgressBar percent={progressPercent} />}
        <div style={S.cardFooter}>
          <div
            style={S.starRating}
            role="radiogroup"
            aria-label={t('library.card.rating', { rank: currentRank })}
            onMouseLeave={() => setHoverRank(null)}
            onKeyDown={handleRankKeyDown}
            tabIndex={0}
          >
            <svg width="0" height="0" style={{ position: 'absolute' }}>
              <defs>
                <linearGradient id={gradientId}>
                  <stop offset="50%" stopColor="var(--cx-accent)" />
                  <stop offset="50%" stopColor="var(--line)" />
                </linearGradient>
              </defs>
            </svg>
            {[1, 2, 3, 4, 5].map((s) => {
              const displayRank = hoverRank ?? currentRank;
              const isHalf = displayRank >= s - 0.5 && displayRank < s;
              const isFull = displayRank >= s;
              return (
                <span
                  key={s}
                  role="radio"
                  aria-checked={isFull || isHalf}
                  aria-label={tp('library.card.star', s)}
                  style={S.starBtn}
                  onMouseMove={(e) => handleStarMouseMove(e, s)}
                  onClick={(e) => handleRankClick(e, isHalf ? s - 0.5 : s)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill={
                      isFull ? 'var(--cx-accent)' : isHalf ? `url(#${gradientId})` : 'var(--line)'
                    }
                    stroke="none"
                  >
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                </span>
              );
            })}
            {hoverRank !== null && <span style={S.rankTooltip}>{hoverRank}</span>}
          </div>
          {currentRank > 0 && (
            <button
              style={S.clearRankBtn}
              onClick={handleClearRank}
              aria-label={t('library.card.clearRating')}
            >
              ×
            </button>
          )}
          <button
            style={S.removeBtn}
            onClick={handleRemove}
            aria-label={t('library.card.delete', { title: book.title })}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6h18" />
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   Estilos
   ========================================================================== */

const S: Record<string, React.CSSProperties> = {
  stage: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 16px 28px' },
  topbar: { marginBottom: 24 },
  sub: { color: 'var(--tx)', fontSize: 20, marginTop: 6 },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
    gap: 28,
  },
  chips: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 28 },
  chip: {
    padding: '8px 14px',
    fontSize: 18,
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  chipActive: {
    background: 'var(--cx-accent)',
    color: 'var(--cx-on-accent)',
    border: '2px solid transparent',
  },
  filterRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    padding: '0 0 6px',
    flexWrap: 'wrap',
    marginBottom: 28,
  },
  filterGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  filterLabel: {
    fontSize: 18,
    color: 'var(--tx)',
  },
  chipsSmall: { display: 'flex', gap: 8 },
  chipSm: {
    padding: '8px 14px',
    fontSize: 18,
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  chipSmActive: {
    background: 'var(--cx-accent)',
    color: 'var(--cx-on-accent)',
    border: '2px solid transparent',
  },
  select: {
    padding: '8px 14px',
    fontSize: 18,
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    fontFamily: 'inherit',
    cursor: 'pointer',
    appearance: 'auto' as const,
  },
  importProgress: { marginBottom: 20 },
  importProgressText: { fontSize: 20, marginTop: 8 },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
    padding: '80px 20px',
    color: 'var(--tx)',
    textAlign: 'center',
  },
  emptyCol: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
    padding: '60px 20px',
    color: 'var(--tx)',
    textAlign: 'center',
  },
  emptyBookmarks: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
    padding: '80px 20px',
    color: 'var(--tx)',
    textAlign: 'center',
  },
  bookmarksList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  bookmarkItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 16px',
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
  },
  bookmarkContent: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    cursor: 'pointer',
  },
  bookmarkIcon: { width: 32, height: 32, display: 'grid', placeItems: 'center', flexShrink: 0 },
  bookmarkInfo: { flex: 1, minWidth: 0 },
  bookmarkTitle: {
    fontFamily: 'var(--font-ui)',
    color: 'var(--tx-hi)',
    fontSize: 19,
    lineHeight: 1.3,
    marginBottom: 2,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  bookmarkMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    color: 'var(--tx)',
    fontSize: 18,
  },
  bookmarkDot: { opacity: 0.5 },
  bookmarkDelete: {
    padding: '6px 8px',
    background: 'transparent',
    border: '2px solid transparent',
    color: 'var(--tx)',
    cursor: 'pointer',
    display: 'grid',
    placeItems: 'center',
    fontFamily: 'inherit',
    flexShrink: 0,
  },
  notesToolbar: {
    display: 'flex',
    gap: 10,
    marginBottom: 16,
    flexWrap: 'wrap',
  },
  notesSelect: {
    padding: '8px 12px',
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    fontSize: 18,
    fontFamily: 'inherit',
    cursor: 'pointer',
    minWidth: 180,
  },
  notesActionBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    background: 'var(--ink-850)',
    border: '2px solid var(--cx-accent)',
    color: 'var(--tx)',
    fontSize: 18,
    fontFamily: 'inherit',
    cursor: 'pointer',
  },
  notesNotice: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '10px 14px',
    marginBottom: 16,
    background: 'var(--ink-850)',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    fontSize: 18,
    lineHeight: 1.4,
    overflowWrap: 'anywhere',
  },
  notesNoticeClose: {
    background: 'transparent',
    border: 'none',
    color: 'var(--tx)',
    fontSize: 25,
    lineHeight: 1,
    cursor: 'pointer',
    padding: '0 4px',
    fontFamily: 'inherit',
    flexShrink: 0,
  },
  noteBody: {
    fontSize: 19,
    color: 'var(--tx)',
    lineHeight: 1.45,
    marginBottom: 2,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  noteQuote: {
    fontSize: 18,
    fontStyle: 'italic',
    color: 'var(--tx)',
    borderLeft: '2px solid var(--line)',
    paddingLeft: 8,
    marginBottom: 4,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere',
  },
  highlightSwatch: {
    width: 18,
    height: 34,
    border: '2px solid var(--line)',
    flexShrink: 0,
  },
  highlightLabel: {
    fontSize: 18,
    color: 'var(--tx)',
    marginBottom: 2,
  },
  emptyTitle: {
    fontFamily: 'var(--font-ui)',
    color: 'var(--tx)',
    fontSize: 25,
    margin: 0,
  },
  emptyHint: { fontSize: 19, color: 'var(--tx)', margin: 0, maxWidth: 340 },
  card: {
    width: '100%',
    textAlign: 'left',
    display: 'flex',
    flexDirection: 'column',
    gap: 11,
    cursor: 'pointer',
    background: 'none',
    border: 'none',
    padding: 0,
    fontFamily: 'inherit',
  },
  cover: { position: 'relative', aspectRatio: '2/3', margin: 4 },
  cardBody: { display: 'flex', flexDirection: 'column', gap: 3, padding: '0 2px' },
  cardTitle: {
    fontFamily: 'var(--font-ui)',
    color: 'var(--tx-hi)',
    fontSize: 21,
    lineHeight: 1.25,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  } as React.CSSProperties,
  cardAuthor: {
    color: 'var(--tx)',
    fontSize: 18,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  cardMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    marginTop: 5,
    color: 'var(--tx)',
    fontSize: 18,
  },
  cardFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 8,
    borderTop: '2px solid var(--ink-800)',
  },
  starRating: { display: 'flex', gap: 2, alignItems: 'center' },
  starBtn: {
    cursor: 'pointer',
    display: 'inline-flex',
    padding: 2,
  },
  rankTooltip: {
    fontSize: 18,
    color: 'var(--cx-accent)',
    marginLeft: 4,
  },
  clearRankBtn: {
    padding: '1px 5px',
    background: 'transparent',
    border: 'none',
    color: 'var(--tx)',
    cursor: 'pointer',
    fontSize: 18,
    lineHeight: 1,
    fontFamily: 'inherit',
  },
  removeBtn: {
    padding: '3px 8px',
    background: 'transparent',
    border: '2px solid var(--line)',
    color: 'var(--tx)',
    cursor: 'pointer',
    display: 'grid',
    placeItems: 'center',
    fontFamily: 'inherit',
  },
  headRow: { display: 'flex', alignItems: 'center', gap: 18 },
  h1: {
    fontFamily: 'var(--font-title)',
    fontWeight: 400,
    color: 'var(--tx-hi)',
    fontSize: 56,
    lineHeight: 1,
    margin: 0,
  },
  coverImg: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  spinner: {
    border: '4px solid var(--ink-700)',
    borderTopColor: 'var(--cx-accent)',
    animation: 'spin 1s steps(8) infinite',
  },
};
