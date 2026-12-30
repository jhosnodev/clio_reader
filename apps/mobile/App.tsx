import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Alert, SafeAreaView, Platform, ToastAndroid } from 'react-native';
import { DEFAULT_USER_SETTINGS, type Book, type PaletteMode, type Rank } from '@clio-reader/domain';
import {
  annotationMarkdownLabels,
  coerceLocale,
  getLocale,
  setLocale,
  type Locale,
} from '@clio-reader/i18n';
import { createBookNoteManaged } from '@clio-reader/annotations';
import { listBooks, removeBook } from '@clio-reader/library';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { NotesScreen } from './src/screens/NotesScreen';
import { ReaderScreen } from './src/screens/ReaderScreen';
import { useAppLifecycle } from './src/bridges/lifecycle';
import { createMobileBridge } from './src/bridges/mobile-bridge';
import { createRepository } from './src/repository';
import { initFeedbackService } from './src/feedback/service';
import { importFilesToLibrary, type ImportFilesProgress } from './src/library/import-book';
import type { FileSource } from '@clio-reader/reader-core';
import {
  buildAnnotationsMarkdown,
  importAnnotationsMarkdown,
  shareAnnotationsMarkdown,
} from './src/library/annotations-transfer';
import { bootstrapLocale, useT } from './src/i18n';
import type { LibraryTab } from './src/components/LibraryTabs';

const repository = createRepository();
initFeedbackService(repository);
const bridge = createMobileBridge();

bootstrapLocale();

export default function App(): JSX.Element {
  const { t, tp } = useT();
  const [books, setBooks] = useState<readonly Book[]>([]);
  const [progressByBook, setProgressByBook] = useState<Record<string, number>>({});
  const [openBook, setOpenBook] = useState<{ book: Book; initialLocator?: string } | null>(null);
  const [tab, setTab] = useState<LibraryTab>('library');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportFilesProgress | null>(null);
  const [palettePref, setPalettePref] = useState<{ id: string; mode: PaletteMode }>({
    id: DEFAULT_USER_SETTINGS.paletteId,
    mode: DEFAULT_USER_SETTINGS.mode,
  });

  const loadBooks = useCallback(async (): Promise<void> => {
    try {
      const loaded = await listBooks(repository, { sortBy: 'addedAt', sortDirection: 'desc' });
      setBooks(loaded);
      const progress = await repository.listAllProgress();
      const map: Record<string, number> = {};
      for (const item of progress) {
        map[item.bookId] = Math.round(item.percent * 100);
      }
      setProgressByBook(map);
    } catch (err) {
      console.warn('[mobile] error cargando biblioteca:', err);
    }
  }, []);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks]);

  useEffect(() => {
    void repository
      .getUserSettings()
      .then((settings) => {
        const stored = coerceLocale(settings.locale);
        if (stored) setLocale(stored);
        setPalettePref({ id: settings.paletteId, mode: settings.mode });
      })
      .catch((err) => {
        console.warn('[mobile] error cargando idioma:', err);
      });
  }, []);

  const handleLocaleChange = useCallback((locale: Locale): void => {
    setLocale(locale);
    void repository
      .getUserSettings()
      .then((settings) => repository.saveUserSettings({ ...settings, locale }))
      .catch((err) => {
        console.warn('[mobile] error guardando idioma:', err);
      });
  }, []);

  const handlePaletteChange = useCallback((paletteId: string): void => {
    setPalettePref((prev) => ({ id: paletteId, mode: prev.mode }));
    void repository
      .getUserSettings()
      .then((settings) => repository.saveUserSettings({ ...settings, paletteId }))
      .catch((err) => {
        console.warn('[mobile] error guardando paleta:', err);
      });
  }, []);

  useAppLifecycle(
    () => {
      console.log('[mobile] app suspendida');
    },
    () => {
      console.log('[mobile] app reanudada');
      void loadBooks();
    },
  );

  const runImport = useCallback(
    async (pick: () => Promise<FileSource[] | null>): Promise<void> => {
      if (importing) return;
      setImporting(true);
      try {
        const sources = await pick();
        if (!sources) return;
        if (sources.length === 0) {
          Alert.alert(t('library.import.noBooks'));
          return;
        }
        const result = await importFilesToLibrary(bridge, repository, sources, setImportProgress);
        await loadBooks();
        const problems = [...result.unreadable, ...result.failed];
        if (problems.length > 0) {
          Alert.alert(
            t('library.importBookFailedTitle'),
            tp('library.import.unreadable', problems.length, { names: problems.join(', ') }),
          );
        }
      } catch (err) {
        console.warn('[mobile] error importando libros:', err);
        const message = err instanceof Error ? err.message : t('library.importBookFailed');
        Alert.alert(t('library.importBookFailedTitle'), message);
      } finally {
        setImportProgress(null);
        setImporting(false);
      }
    },
    [importing, loadBooks, t, tp],
  );

  const handleImportFiles = useCallback(
    () => void runImport(() => bridge.pickBookFiles()),
    [runImport],
  );
  const handleImportFolder = useCallback(
    () => void runImport(() => bridge.pickBookFolder()),
    [runImport],
  );

  const handleOpenBook = useCallback(async (book: Book, initialLocator?: string): Promise<void> => {
    try {
      await repository.upsertBook({
        ...book,
        lastOpenedAt: Date.now(),
        readingStatus: 'reading',
      });
    } catch (err) {
      console.warn('[mobile] error marcando libro como abierto:', err);
    }
    setOpenBook({ book, ...(initialLocator ? { initialLocator } : {}) });
  }, []);

  const handleCloseBook = useCallback((): void => {
    setOpenBook(null);
    void loadBooks();
  }, [loadBooks]);

  const handleRemoveBook = useCallback(
    async (book: Book): Promise<void> => {
      try {
        await removeBook(repository, book.id);
        await loadBooks();
      } catch (err) {
        console.warn('[mobile] error eliminando libro:', err);
      }
      void bridge.deleteFile(book.uri).catch(() => {
        /* limpieza best-effort del archivo copiado */
      });
    },
    [loadBooks],
  );

  const handleSaveRank = useCallback(
    async (book: Book, rank: Rank): Promise<void> => {
      try {
        await repository.upsertBook({ ...book, rank });
        await loadBooks();
      } catch (err) {
        console.warn('[mobile] error guardando rank:', err);
      }
    },
    [loadBooks],
  );

  const handleSaveGeneralNote = useCallback(
    async (book: Book, body: string): Promise<boolean> => {
      try {
        await createBookNoteManaged(repository, book.id, book.format, body);
        if (Platform.OS === 'android') {
          ToastAndroid.show(t('library.notes.general.saved'), ToastAndroid.SHORT);
        }
        return true;
      } catch (err) {
        console.warn('[mobile] error guardando nota general:', err);
        Alert.alert(t('library.notes.general.saveFailed'));
        return false;
      }
    },
    [repository, t],
  );

  const handleExportAnnotations = useCallback(
    async (book: Book): Promise<void> => {
      try {
        const markdown = await buildAnnotationsMarkdown(
          repository,
          book,
          annotationMarkdownLabels(getLocale()),
        );
        await shareAnnotationsMarkdown(markdown, book.title);
      } catch (err) {
        console.warn('[mobile] error exportando anotaciones:', err);
        Alert.alert(t('export.title'), t('library.export.failed'));
      }
    },
    [t],
  );

  const handleImportAnnotations = useCallback(
    async (book: Book): Promise<void> => {
      try {
        const fileSource = await bridge.pickFile();
        if (!fileSource) return;
        const markdown = await bridge.readFileText(fileSource.uri);
        const outcome = await importAnnotationsMarkdown(repository, books, book.id, markdown);
        await loadBooks();
        if (outcome.status === 'invalid') {
          Alert.alert(t('library.import.invalidFile'));
          return;
        }
        const skipped =
          outcome.skipped > 0 ? ` ${tp('library.import.annotationsSkipped', outcome.skipped)}` : '';
        if (outcome.status === 'empty') {
          Alert.alert(t('library.import.emptyFile') + skipped);
        } else if (outcome.status === 'wrongBook') {
          Alert.alert(
            tp('library.import.wrongBook', outcome.total, { title: outcome.targetTitle }) + skipped,
          );
        } else if (outcome.status === 'otherBook') {
          Alert.alert(
            outcome.targetTitle,
            tp('library.import.toOtherBook', outcome.total, { title: outcome.targetTitle }) +
              skipped,
          );
        } else {
          Alert.alert(tp('library.import.toThisBook', outcome.total) + skipped);
        }
      } catch (err) {
        console.warn('[mobile] error importando anotaciones:', err);
        Alert.alert(t('library.import.failed'));
      }
    },
    [books, loadBooks, t, tp],
  );

  if (openBook) {
    return (
      <SafeAreaView style={styles.container}>
        <ReaderScreen
          bookId={openBook.book.id}
          fileUri={openBook.book.uri}
          format={openBook.book.format}
          title={openBook.book.title}
          author={openBook.book.author}
          coverImage={openBook.book.coverImage}
          rank={openBook.book.rank}
          {...(openBook.initialLocator ? { initialLocator: openBook.initialLocator } : {})}
          bridge={bridge}
          repository={repository}
          paletteId={palettePref.id}
          paletteMode={palettePref.mode}
          onClose={handleCloseBook}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {tab === 'library' ? (
        <LibraryScreen
          books={books}
          progressByBook={progressByBook}
          importing={importing}
          importProgress={importProgress}
          canImportFolder={Platform.OS === 'android'}
          onOpenBook={(book) => void handleOpenBook(book)}
          onImportFiles={handleImportFiles}
          onImportFolder={handleImportFolder}
          onRemoveBook={(book) => void handleRemoveBook(book)}
          onSaveRank={(book, rank) => void handleSaveRank(book, rank)}
          onExportAnnotations={handleExportAnnotations}
          onImportAnnotations={handleImportAnnotations}
          onSaveGeneralNote={handleSaveGeneralNote}
          tab={tab}
          onTabChange={setTab}
          onLocaleChange={handleLocaleChange}
          paletteId={palettePref.id}
          onPaletteChange={handlePaletteChange}
        />
      ) : (
        <NotesScreen
          books={books}
          repository={repository}
          tab={tab}
          onTabChange={setTab}
          onOpenBook={(book, locator) => void handleOpenBook(book, locator)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#100f18',
  },
});
