import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Book, Rank } from '@clio-reader/domain';
import type { Locale } from '@clio-reader/i18n';
import { BookActionsModal } from '../components/BookActionsModal';
import { BookCard } from '../components/BookCard';
import { ExportAnnotationsModal } from '../components/ExportAnnotationsModal';
import { FilterChips } from '../components/FilterChips';
import {
  DEFAULT_COLLECTION_FILTERS,
  LibraryCollection,
  type CollectionFilters,
} from '../components/LibraryCollection';
import { LibraryHome } from '../components/LibraryHome';
import type { ImportFilesProgress } from '../library/import-book';
import { GeneralNoteModal } from '../components/GeneralNoteModal';
import { LibraryTabs, type LibraryTab } from '../components/LibraryTabs';
import { SettingsScreen } from './SettingsScreen';
import { useT } from '../i18n';

interface LibraryScreenProps {
  books: readonly Book[];
  progressByBook: Readonly<Record<string, number>>;
  importing: boolean;
  onOpenBook: (book: Book) => void;
  importProgress: ImportFilesProgress | null;
  canImportFolder: boolean;
  onImportFiles: () => void;
  onImportFolder: () => void;
  onRemoveBook: (book: Book) => void;
  onSaveRank: (book: Book, rank: Rank) => void;
  onExportAnnotations: (book: Book) => Promise<void>;
  onImportAnnotations: (book: Book) => Promise<void>;
  onSaveGeneralNote: (book: Book, body: string) => Promise<boolean>;
  tab: LibraryTab;
  onTabChange: (tab: LibraryTab) => void;
  onLocaleChange: (locale: Locale) => void;
  paletteId: string;
  onPaletteChange: (paletteId: string) => void;
}

export function LibraryScreen({
  books,
  progressByBook,
  importing,
  onOpenBook,
  importProgress,
  canImportFolder,
  onImportFiles,
  onImportFolder,
  onRemoveBook,
  onSaveRank,
  onExportAnnotations,
  onImportAnnotations,
  onSaveGeneralNote,
  tab,
  onTabChange,
  onLocaleChange,
  paletteId,
  onPaletteChange,
}: LibraryScreenProps): JSX.Element {
  const { t, locale } = useT();
  const [exportBook, setExportBook] = useState<Book | null>(null);
  const [exportBusy, setExportBusy] = useState<'export' | 'import' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [generalNoteBook, setGeneralNoteBook] = useState<Book | null>(null);
  const [menuBook, setMenuBook] = useState<Book | null>(null);
  const [view, setView] = useState<'home' | 'collection'>('home');
  const [filters, setFilters] = useState<CollectionFilters>(DEFAULT_COLLECTION_FILTERS);
  const [focusSearch, setFocusSearch] = useState(false);

  const confirmRemove = (book: Book): void => {
    Alert.alert(t('library.deleteBookTitle'), t('app.deleteBookConfirm', { title: book.title }), [
      { text: t('app.cancel'), style: 'cancel' },
      { text: t('app.delete'), style: 'destructive', onPress: () => onRemoveBook(book) },
    ]);
  };

  const openBookMenu = (book: Book): void => setMenuBook(book);

  const openSearch = (): void => {
    setFilters(DEFAULT_COLLECTION_FILTERS);
    setFocusSearch(true);
    setView('collection');
  };

  const renderCard = (item: Book, width?: number): JSX.Element => (
    <BookCard
      key={item.id}
      title={item.title}
      author={item.author}
      format={item.format}
      addedAt={item.addedAt}
      lastOpenedAt={item.lastOpenedAt}
      readingStatus={item.readingStatus}
      rank={item.rank}
      coverImage={item.coverImage}
      progressPercent={progressByBook[item.id]}
      onPress={() => onOpenBook(item)}
      onLongPress={() => openBookMenu(item)}
      onSaveRank={(rank) => onSaveRank(item, rank)}
      {...(width !== undefined ? { style: { width } } : {})}
    />
  );

  const handleExport = async (): Promise<void> => {
    if (!exportBook) return;
    try {
      setExportBusy('export');
      await onExportAnnotations(exportBook);
    } finally {
      setExportBusy(null);
      setExportBook(null);
    }
  };

  const handleImport = async (): Promise<void> => {
    if (!exportBook) return;
    try {
      setExportBusy('import');
      await onImportAnnotations(exportBook);
    } finally {
      setExportBusy(null);
      setExportBook(null);
    }
  };

  if (settingsOpen) {
    return (
      <SettingsScreen
        paletteId={paletteId}
        onPaletteChange={onPaletteChange}
        locale={locale}
        onLocaleChange={onLocaleChange}
        onBack={() => setSettingsOpen(false)}
      />
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{t('library.title')}</Text>
          <Text style={styles.sub}>{t('library.tagline')}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[
              styles.iconButton,
              styles.iconButtonPrimary,
              importing && styles.iconButtonDisabled,
            ]}
            onPress={() => {
              if (!canImportFolder) {
                onImportFiles();
                return;
              }
              Alert.alert(t('library.import'), undefined, [
                { text: t('app.cancel'), style: 'cancel' },
                { text: t('library.import.folder'), onPress: onImportFolder },
                { text: t('library.import.files'), onPress: onImportFiles },
              ]);
            }}
            disabled={importing}
            accessibilityRole="button"
            accessibilityLabel={t('library.import')}
          >
            <Text style={[styles.iconButtonGlyph, styles.iconButtonPrimaryGlyph]}>+</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => setSettingsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('settings.title')}
          >
            <Text style={styles.iconButtonGlyph}>⚙</Text>
          </TouchableOpacity>
        </View>
      </View>
      {importProgress && (
        <View style={styles.importBanner} accessibilityLiveRegion="polite">
          <Text style={styles.importBannerText} numberOfLines={1}>
            {t('library.import.progress', {
              current: importProgress.current,
              done: importProgress.done + 1,
              total: importProgress.total,
            })}
          </Text>
        </View>
      )}
      <View style={styles.content}>
        {books.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>📚</Text>
            <Text style={styles.emptyTitle}>{t('library.notes.emptyBooks')}</Text>
            <Text style={styles.emptyHint}>{t('library.notes.emptyBooksHint')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.viewSwitch}>
              <FilterChips<'home' | 'collection'>
                options={[
                  { key: 'home', label: t('library.rail.home') },
                  { key: 'collection', label: t('library.rail.collection') },
                ]}
                value={view}
                onChange={(next) => {
                  setFocusSearch(false);
                  setView(next);
                }}
              />
            </View>
            {view === 'home' ? (
              <LibraryHome books={books} renderCard={renderCard} onSearchPress={openSearch} />
            ) : (
              <LibraryCollection
                books={books}
                filters={filters}
                onFiltersChange={setFilters}
                autoFocusSearch={focusSearch}
                renderCard={(item) => renderCard(item)}
              />
            )}
          </>
        )}
      </View>
      <LibraryTabs tab={tab} onTabChange={onTabChange} />
      <BookActionsModal
        book={menuBook}
        onAddGeneralNote={setGeneralNoteBook}
        onTransferAnnotations={setExportBook}
        onDelete={confirmRemove}
        onClose={() => setMenuBook(null)}
      />
      <ExportAnnotationsModal
        book={exportBook}
        busy={exportBusy}
        onExport={() => void handleExport()}
        onImport={() => void handleImport()}
        onClose={() => {
          if (exportBusy === null) setExportBook(null);
        }}
      />
      <GeneralNoteModal
        visible={generalNoteBook !== null}
        bookTitle={generalNoteBook?.title ?? ''}
        onSave={(body) =>
          generalNoteBook ? onSaveGeneralNote(generalNoteBook, body) : Promise.resolve(false)
        }
        onClose={() => setGeneralNoteBook(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#100f18',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#221f33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonDisabled: {
    opacity: 0.5,
  },
  iconButtonPrimary: {
    backgroundColor: '#c9a24b',
    borderColor: '#c9a24b',
  },
  iconButtonGlyph: {
    color: '#c9a24b',
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
    textAlign: 'center',
    includeFontPadding: false,
  },
  iconButtonPrimaryGlyph: {
    color: '#100f18',
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 28,
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: '#efe9dd',
  },
  sub: {
    fontSize: 13,
    color: '#8b8598',
    marginTop: 2,
  },
  content: {
    flex: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 20,
  },
  emptyIcon: {
    fontSize: 40,
    opacity: 0.4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#cbc4ba',
  },
  emptyHint: {
    fontSize: 14,
    color: '#6a657a',
    textAlign: 'center',
  },
  importBanner: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#2a2418',
    borderBottomWidth: 1,
    borderBottomColor: '#c9a24b',
  },
  importBannerText: {
    fontSize: 13,
    color: '#c9a24b',
  },
  viewSwitch: {
    paddingTop: 14,
  },
});
