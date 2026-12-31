/**
 * App.tsx — Componente raíz de Clio Reader
 *
 * Principios aplicados:
 * - DIP: Crea y expone el repository (abstracción) que los hijos consumen
 * - SRP: Solo orquesta la navegación entre vistas, no contiene lógica de negocio
 * - Explícito: Los datos fluyen de arriba hacia abajo via props
 */

import { useState, useCallback, useRef, useEffect, type CSSProperties } from 'react';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { useAppLifecycle } from './bridges/lifecycle';
import { bridge } from './bridges/bridge-singleton';
import { createDatabaseBridge } from './bridges/database';
import { importBook, listBooks, removeBook, generateId } from '@clio-reader/library';
import { DEFAULT_USER_SETTINGS, type Book, type PaletteMode } from '@clio-reader/domain';
import { detectBookFormat } from '@clio-reader/reader-core';
import { followClioLink, type ReaderController } from './clio-link';
import { extractBookMetadata, UnreadableBookError } from './import/book-metadata';
import {
  applyTheme,
  savePalettePreference,
  loadPalettePreference,
  getPalette,
  PALETTES,
} from './themes';
import { coerceLocale, getLocale, setLocale, type Locale } from '@clio-reader/i18n';
import { persistLocale, useT } from './i18n';
import { scheduleInitialSync } from './feedback/sync';

/* ==========================================================================
   Dependencias — DIP: se crean una vez y se inyectan
   ========================================================================== */

const repository = createDatabaseBridge();

/* ==========================================================================
   Componente raíz
   ========================================================================== */

interface OpenBook {
  /** Cambia en cada apertura para que el lector empiece de cero. */
  readonly key: number;
  readonly id: string;
  readonly uri: string;
  readonly title: string;
  readonly author?: string | undefined;
  readonly coverImage?: string | undefined;
  readonly format: string;
  readonly rank?: number | undefined;
  readonly initialLocator?: string | undefined;
}

export interface ImportNotice {
  readonly unreadable: readonly string[];
}

export interface ImportProgress {
  readonly total: number;
  readonly imported: number;
  readonly skipped: number;
  readonly current: string;
}

async function persistPaletteSettings(paletteId: string, mode: PaletteMode): Promise<void> {
  try {
    const settings = await repository.getUserSettings();
    if (settings.paletteId === paletteId && settings.mode === mode) return;
    await repository.saveUserSettings({ ...settings, paletteId, mode });
  } catch (err) {
    console.warn('[palette] no se pudo guardar el ajuste en la base de datos:', err);
  }
}

export function App(): JSX.Element {
  const { t, locale } = useT();
  const [openBook, setOpenBook] = useState<OpenBook | null>(null);
  const [books, setBooks] = useState<readonly Book[]>([]);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importNotice, setImportNotice] = useState<ImportNotice | null>(null);

  // Theme state: palette ID + dark/light mode
  const [cachedPalette] = useState(loadPalettePreference);
  const [paletteId, setPaletteId] = useState<string>(
    () => cachedPalette?.id ?? DEFAULT_USER_SETTINGS.paletteId,
  );
  const [theme, setTheme] = useState<PaletteMode>(
    () => cachedPalette?.mode ?? DEFAULT_USER_SETTINGS.mode,
  );
  const paletteHydratedRef = useRef(cachedPalette !== null);

  const isLoadingRef = useRef(false);
  const openCountRef = useRef(0);
  const openBookIdRef = useRef<string | null>(null);
  openBookIdRef.current = openBook?.id ?? null;
  const readerRef = useRef<ReaderController | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(paletteId, theme);
    savePalettePreference(paletteId, theme);
    if (paletteHydratedRef.current) void persistPaletteSettings(paletteId, theme);
  }, [paletteId, theme]);

  useEffect(() => {
    if (paletteHydratedRef.current) return;
    let cancelled = false;
    repository
      .getUserSettings()
      .then((settings) => {
        if (cancelled) return;
        paletteHydratedRef.current = true;
        if (PALETTES.some((palette) => palette.id === settings.paletteId)) {
          setPaletteId(settings.paletteId);
        }
        setTheme(settings.mode);
      })
      .catch((err) => {
        paletteHydratedRef.current = true;
        console.warn('[palette] no se pudo leer el ajuste desde la base de datos:', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    scheduleInitialSync();
  }, []);

  // Hydrate locale from the database (source of truth for native dialogs)
  useEffect(() => {
    let cancelled = false;
    repository
      .getUserSettings()
      .then((settings) => {
        if (cancelled) return;
        const stored = coerceLocale(settings.locale);
        if (stored && stored !== getLocale()) {
          setLocale(stored);
          persistLocale(stored);
        }
      })
      .catch((err) => {
        console.warn('[locale] no se pudo leer el ajuste desde la base de datos:', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSetLocale = useCallback(async (next: Locale) => {
    setLocale(next);
    persistLocale(next);
    try {
      const settings = await repository.getUserSettings();
      await repository.saveUserSettings({ ...settings, locale: next });
    } catch (err) {
      console.warn('[locale] no se pudo guardar el ajuste en la base de datos:', err);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setPalette = useCallback((id: string) => {
    setPaletteId(id);
  }, []);

  /* ----- Ciclo de vida ----- */
  useAppLifecycle(
    () => {
      console.log('App suspendiendo...');
    },
    () => {
      console.log('App reanudando...');
    },
  );

  /* ----- Cargar libros ----- */
  const loadBooks = useCallback(async () => {
    try {
      console.log('[loadBooks] cargando libros...');
      const loadedBooks = await listBooks(repository, {
        sortBy: 'addedAt',
        sortDirection: 'desc',
      });
      console.log('[loadBooks] libros cargados:', loadedBooks.length);
      setBooks(loadedBooks);
    } catch (err) {
      console.error('[loadBooks] error:', err);
    }
  }, []);

  /* ----- Importar libro ----- */
  const handleImportBook = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setImportNotice(null);

    try {
      console.log('[import] picker abierto');
      const fileSource = await bridge.pickFile();
      console.log('[import] archivo seleccionado:', fileSource);
      if (!fileSource) {
        console.log('[import] cancelado por el usuario');
        return;
      }

      const format = detectBookFormat(fileSource.name);
      console.log('[import] archivo:', fileSource.name, 'formato detectado:', format);

      const id = generateId();
      const metadata = await extractBookMetadata(
        format,
        fileSource,
        await bridge.readFile(fileSource.uri),
      );
      await importBook(repository, { id, format, uri: fileSource.uri, ...metadata });
      console.log('[import] libro guardado');

      await loadBooks();
      console.log('[import] lista de libros recargada');
    } catch (err) {
      if (err instanceof UnreadableBookError) setImportNotice({ unreadable: [err.fileName] });
      console.error('[import] error:', err);
    } finally {
      isLoadingRef.current = false;
    }
  }, [loadBooks]);

  /* ----- Importar múltiples archivos ----- */
  const handleImportFiles = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setImportNotice(null);

    try {
      console.log('[importFiles] picker abierto');
      const fileSources = await bridge.pickFiles();
      console.log('[importFiles] archivos seleccionados:', fileSources.length);
      if (fileSources.length === 0) {
        console.log('[importFiles] cancelado por el usuario');
        return;
      }

      let imported = 0;
      let skipped = 0;
      const unreadable: string[] = [];

      for (let i = 0; i < fileSources.length; i++) {
        const fileSource = fileSources[i]!;
        setImportProgress({
          total: fileSources.length,
          imported,
          skipped,
          current: fileSource.name,
        });

        try {
          const format = detectBookFormat(fileSource.name);
          const id = generateId();
          const metadata = await extractBookMetadata(
            format,
            fileSource,
            await bridge.readFile(fileSource.uri),
          );
          await importBook(repository, { id, format, uri: fileSource.uri, ...metadata });
          imported++;
          console.log('[importFiles] libro importado:', metadata.title);
        } catch (err) {
          if (err instanceof Error && err.name === 'DuplicateBookError') {
            skipped++;
            console.log('[importFiles] libro duplicado, omitido:', fileSource.name);
          } else {
            if (err instanceof UnreadableBookError) unreadable.push(fileSource.name);
            console.error('[importFiles] error importando:', fileSource.name, err);
          }
        }
      }

      setImportProgress(null);
      if (unreadable.length > 0) setImportNotice({ unreadable });
      await loadBooks();
      console.log(`[importFiles] completado: ${imported} importados, ${skipped} omitidos`);
    } catch (err) {
      console.error('[importFiles] error:', err);
      setImportProgress(null);
    } finally {
      isLoadingRef.current = false;
    }
  }, [loadBooks]);

  /* ----- Importar desde carpeta ----- */
  const handleImportFolder = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setImportNotice(null);

    try {
      console.log('[importFolder] seleccionando carpeta...');
      const folderPath = await bridge.pickFolder();
      console.log('[importFolder] carpeta seleccionada:', folderPath);
      if (!folderPath) {
        console.log('[importFolder] cancelado por el usuario');
        return;
      }

      console.log('[importFolder] leyendo archivos de la carpeta...');
      const fileSources = await bridge.readFolderBooks(folderPath);
      console.log('[importFolder] archivos encontrados:', fileSources.length);

      if (fileSources.length === 0) {
        console.log('[importFolder] no se encontraron libros en la carpeta');
        setImportProgress(null);
        return;
      }

      let imported = 0;
      let skipped = 0;
      const unreadable: string[] = [];

      for (let i = 0; i < fileSources.length; i++) {
        const fileSource = fileSources[i]!;
        setImportProgress({
          total: fileSources.length,
          imported,
          skipped,
          current: fileSource.name,
        });

        try {
          const format = detectBookFormat(fileSource.name);
          const id = generateId();
          const metadata = await extractBookMetadata(
            format,
            fileSource,
            await bridge.readFile(fileSource.uri),
          );
          await importBook(repository, { id, format, uri: fileSource.uri, ...metadata });
          imported++;
          console.log('[importFolder] libro importado:', metadata.title);
        } catch (err) {
          if (err instanceof Error && err.name === 'DuplicateBookError') {
            skipped++;
            console.log('[importFolder] libro duplicado, omitido:', fileSource.name);
          } else {
            if (err instanceof UnreadableBookError) unreadable.push(fileSource.name);
            console.error('[importFolder] error importando:', fileSource.name, err);
          }
        }
      }

      setImportProgress(null);
      if (unreadable.length > 0) setImportNotice({ unreadable });
      await loadBooks();
      console.log(`[importFolder] completado: ${imported} importados, ${skipped} omitidos`);
    } catch (err) {
      console.error('[importFolder] error:', err);
      setImportProgress(null);
    } finally {
      isLoadingRef.current = false;
    }
  }, [loadBooks]);

  /* ----- Abrir libro ----- */
  const handleOpenBook = useCallback(
    async (book: Book, initialLocator?: string) => {
      console.log('[openBook]', book.id, book.title);
      setOpenBook({
        key: ++openCountRef.current,
        id: book.id,
        uri: book.uri,
        title: book.title,
        author: book.author,
        coverImage: book.coverImage,
        format: book.format,
        rank: book.rank,
        initialLocator,
      });
    },
    [repository],
  );

  /* ----- Enlaces clio:// (desde Obsidian) ----- */
  useEffect(() => {
    const openLink = async (): Promise<void> => {
      const link = await window.electronAPI.takeClioLink();
      if (!link) return;
      setLinkNotice(null);
      await followClioLink(repository, link, {
        openBookId: () => openBookIdRef.current,
        reader: () => readerRef.current,
        openBook: handleOpenBook,
        notify: (key) => setLinkNotice(t(key)),
      });
    };
    const handleLink = (): void => {
      openLink().catch((err) => console.error('[clio-link] error abriendo el enlace:', err));
    };
    handleLink();
    return window.electronAPI.onClioLink(handleLink);
  }, [handleOpenBook, t]);

  useEffect(() => {
    if (!linkNotice) return;
    const timer = setTimeout(() => setLinkNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [linkNotice]);

  const handleBookOpened = useCallback(async () => {
    if (!openBook) return;
    try {
      const book = await repository.getBook(openBook.id);
      if (!book) return;
      await repository.upsertBook({ ...book, lastOpenedAt: Date.now(), readingStatus: 'reading' });
    } catch (err) {
      console.warn('[openBook] no se pudo marcar el libro como abierto:', err);
    }
  }, [openBook, repository]);

  /* ----- Cerrar libro ----- */
  const handleCloseBook = useCallback(() => {
    console.log('[closeBook]');
    setOpenBook(null);
    loadBooks();
  }, [loadBooks]);

  /* ----- Guardar ranking desde el reader ----- */
  const handleSaveRankFromReader = useCallback(
    async (rank: number) => {
      if (!openBook) return;
      const book = await repository.getBook(openBook.id);
      if (!book) return;
      await repository.upsertBook({ ...book, rank: rank as import('@clio-reader/domain').Rank });
      setOpenBook((prev) => (prev ? { ...prev, rank } : prev));
      loadBooks();
    },
    [openBook, repository, loadBooks],
  );

  /* ----- Eliminar libro ----- */
  const handleRemoveBook = useCallback(
    async (bookId: string, bookTitle: string) => {
      const confirmed = window.confirm(t('app.deleteBookConfirm', { title: bookTitle }));
      if (!confirmed) return;

      try {
        console.log('[removeBook]', bookId, bookTitle);
        await removeBook(repository, bookId);
        await loadBooks();
        console.log('[removeBook] eliminado');
      } catch (err) {
        console.error('[removeBook] error:', err);
      }
    },
    [t, loadBooks],
  );

  /* ----- Renderizado ----- */
  const linkToast = linkNotice && (
    <div style={linkToastStyle} role="status">
      {linkNotice}
    </div>
  );

  if (openBook) {
    return (
      <>
        <ReaderView
          key={openBook.key}
          controllerRef={readerRef}
          bookId={openBook.id}
          fileUri={openBook.uri}
          format={openBook.format}
          title={openBook.title}
          author={openBook.author}
          coverImage={openBook.coverImage}
          rank={openBook.rank}
          initialLocator={openBook.initialLocator}
          repository={repository}
          paletteId={paletteId}
          theme={theme}
          onClose={handleCloseBook}
          onOpened={handleBookOpened}
          onSaveRank={handleSaveRankFromReader}
        />
        {linkToast}
      </>
    );
  }

  return (
    <>
      <LibraryView
        books={books}
        theme={theme}
        paletteId={paletteId}
        palette={getPalette(paletteId)}
        repository={repository}
        importProgress={importProgress}
        importNotice={importNotice}
        onDismissImportNotice={() => setImportNotice(null)}
        locale={locale}
        onToggleTheme={toggleTheme}
        onSetPalette={setPalette}
        onSetLocale={handleSetLocale}
        onOpenBook={handleOpenBook}
        onImportBook={handleImportBook}
        onImportFiles={handleImportFiles}
        onImportFolder={handleImportFolder}
        onRemoveBook={handleRemoveBook}
        onLoadBooks={loadBooks}
      />
      {linkToast}
    </>
  );
}

const linkToastStyle: CSSProperties = {
  position: 'fixed',
  bottom: 24,
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 1000,
  maxWidth: '80%',
  padding: '10px 16px',
  borderRadius: 8,
  background: 'var(--ink-850)',
  border: '1px solid var(--gold-dim)',
  color: 'var(--tx)',
  fontSize: 14,
};
