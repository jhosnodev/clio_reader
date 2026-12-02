import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Book, Rank } from '@clio-reader/domain';
import type { Locale } from '@clio-reader/i18n';
import { BookCard } from '../components/BookCard';
import { ExportAnnotationsModal } from '../components/ExportAnnotationsModal';
import { LibraryTabs, type LibraryTab } from '../components/LibraryTabs';
import { PalettePicker } from '../components/PalettePicker';
import { useT } from '../i18n';

interface LibraryScreenProps {
  books: readonly Book[];
  progressByBook: Readonly<Record<string, number>>;
  importing: boolean;
  onOpenBook: (book: Book) => void;
  onImportBook: () => void;
  onRemoveBook: (book: Book) => void;
  onSaveRank: (book: Book, rank: Rank) => void;
  onExportAnnotations: (book: Book) => Promise<void>;
  onImportAnnotations: (book: Book) => Promise<void>;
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
  onImportBook,
  onRemoveBook,
  onSaveRank,
  onExportAnnotations,
  onImportAnnotations,
  tab,
  onTabChange,
  onLocaleChange,
  paletteId,
  onPaletteChange,
}: LibraryScreenProps): JSX.Element {
  const { t, locale } = useT();
  const [exportBook, setExportBook] = useState<Book | null>(null);
  const [exportBusy, setExportBusy] = useState<'export' | 'import' | null>(null);

  const confirmRemove = (book: Book): void => {
    Alert.alert(t('library.deleteBookTitle'), t('app.deleteBookConfirm', { title: book.title }), [
      { text: t('app.cancel'), style: 'cancel' },
      { text: t('app.delete'), style: 'destructive', onPress: () => onRemoveBook(book) },
    ]);
  };

  const openBookMenu = (book: Book): void => {
    Alert.alert(book.title, undefined, [
      { text: t('app.cancel'), style: 'cancel' },
      { text: t('export.title'), onPress: () => setExportBook(book) },
      { text: t('app.delete'), style: 'destructive', onPress: () => confirmRemove(book) },
    ]);
  };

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

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{t('library.title')}</Text>
          <Text style={styles.sub}>{t('library.tagline')}</Text>
        </View>
        <View style={styles.headerActions}>
          <PalettePicker paletteId={paletteId} onSelect={onPaletteChange} />
          <TouchableOpacity
            style={styles.localeButton}
            onPress={() => onLocaleChange(locale === 'es' ? 'en' : 'es')}
            accessibilityRole="button"
            accessibilityLabel={t('library.rail.languageSelect')}
          >
            <Text style={styles.localeButtonText}>{locale.toUpperCase()}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.importButton, importing && styles.importButtonDisabled]}
            onPress={onImportBook}
            disabled={importing}
          >
            <Text style={styles.importButtonText}>
              {importing ? t('library.importing') : t('library.import')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.content}>
        {books.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>📚</Text>
            <Text style={styles.emptyTitle}>{t('library.notes.emptyBooks')}</Text>
            <Text style={styles.emptyHint}>{t('library.notes.emptyBooksHint')}</Text>
          </View>
        ) : (
          <FlatList
            data={[...books]}
            keyExtractor={(item) => item.id}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={styles.bookList}
            renderItem={({ item }) => (
              <BookCard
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
              />
            )}
          />
        )}
      </View>
      <LibraryTabs tab={tab} onTabChange={onTabChange} />
      <ExportAnnotationsModal
        book={exportBook}
        busy={exportBusy}
        onExport={() => void handleExport()}
        onImport={() => void handleImport()}
        onClose={() => {
          if (exportBusy === null) setExportBook(null);
        }}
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
  localeButton: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#221f33',
  },
  localeButtonText: {
    color: '#c9a24b',
    fontSize: 13,
    fontWeight: '700',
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
  importButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: '#c9a24b',
    borderRadius: 10,
  },
  importButtonDisabled: {
    opacity: 0.6,
  },
  importButtonText: {
    color: '#100f18',
    fontSize: 14,
    fontWeight: '600',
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
  bookList: {
    padding: 20,
  },
  row: {
    justifyContent: 'space-between',
  },
});
