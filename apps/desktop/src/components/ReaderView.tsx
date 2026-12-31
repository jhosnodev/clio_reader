/**
 * ReaderView.tsx — Vista del lector de libros
 *
 * El toolbar y controles están dentro del webview (reader.html).
 * Este componente solo gestiona: webview, verificación de archivos,
 * inyección de datos, progreso y preferencias.
 */

import { useState, useEffect, useCallback, useRef, type MutableRefObject } from 'react';
import { bridge } from '../bridges/bridge-singleton';
import type { LibraryRepository } from '@clio-reader/library';
import { updateProgress } from '@clio-reader/library';
import {
  createBookNoteManaged,
  createNoteManaged,
  listNotesManaged,
  removeNoteManaged,
  updateNoteManaged,
  createHighlightManaged,
  listHighlightsManaged,
  removeHighlightManaged,
  createBookmarkManaged,
  listBookmarksManaged,
  removeBookmarkManaged,
} from '@clio-reader/annotations';
import type { FeedbackDocumentFormat, ReaderLocator, ReaderPreferences } from '@clio-reader/domain';
import { createDefaultPreferences } from '@clio-reader/domain';
import { buildPaletteCss } from '../themes';
import { FeedbackPanel } from './FeedbackPanel';
import { useT } from '../i18n';
import {
  OPEN_URL_SENTINEL,
  isAllowedExternalUrl,
  isHostRootNavigation,
} from '@clio-reader/reader-core';
import {
  getResumePositionOrder,
  getResumePageScroll,
  getResumeScrollRatio,
  locatorToPercent,
  parseLocator,
} from './reader-progress';
import type { ReaderController } from '../clio-link';

/* ==========================================================================
   Props
   ========================================================================== */

interface ReaderViewProps {
  readonly bookId: string;
  readonly fileUri: string;
  readonly format: string;
  readonly title: string;
  readonly author?: string | undefined;
  readonly coverImage?: string | undefined;
  readonly rank?: number | undefined;
  readonly initialLocator?: string | undefined;
  readonly repository: LibraryRepository;
  readonly paletteId: string;
  readonly theme: 'dark' | 'light';
  readonly controllerRef?: MutableRefObject<ReaderController | null> | undefined;
  readonly onClose: () => void;
  readonly onOpened?: (() => void) | undefined;
  readonly onSaveRank?: ((rank: number) => void) | undefined;
}

/* ==========================================================================
   Estados internos
   ========================================================================== */

type FileStatus = 'checking' | 'found' | 'not-found';

interface ReaderWebview {
  executeJavaScript(code: string): Promise<unknown>;
}

/** Lleva el lector a una anotación o, si no la hay, al progreso guardado. */
async function goToLocator(
  wv: ReaderWebview,
  target: string | undefined,
  savedLocator?: ReaderLocator,
): Promise<void> {
  const noteLocator = parseLocator(target);
  const resumeLocator = noteLocator ?? savedLocator;
  const resumeOrder = getResumePositionOrder(noteLocator ?? undefined, savedLocator);
  if (typeof resumeOrder === 'number') {
    const resumeRatio = getResumeScrollRatio(resumeLocator) ?? null;
    await wv.executeJavaScript(
      `window.__goToChapter && window.__goToChapter(${resumeOrder}, ${JSON.stringify(resumeRatio)}, ${JSON.stringify(target ?? null)})`,
    );
  } else if (
    resumeLocator &&
    (resumeLocator.format === 'pdf' || resumeLocator.format === 'cbz') &&
    typeof resumeLocator.page === 'number'
  ) {
    await wv.executeJavaScript(
      `window.__goToPage && window.__goToPage(${resumeLocator.page}, ${JSON.stringify(getResumePageScroll(resumeLocator) ?? null)})`,
    );
  }
}

/* ==========================================================================
   Helper: build palette CSS string for webview injection
   ========================================================================== */

/* ==========================================================================
   Helper: URL del reader.html resuelta contra la URL del documento host
   (en dev es http://localhost:5173/, en prod file://…/dist/index.html;
   una URL absoluta tipo /reader.html rompería en prod)
   ========================================================================== */

function buildReaderUrl(uri: string, format: string): string {
  const url = new URL('reader.html', window.location.href);
  url.search = `?uri=${encodeURIComponent(uri)}&format=${encodeURIComponent(format)}&_v=${Date.now()}`;
  return url.toString();
}

/* ==========================================================================
   Componente
   ========================================================================== */

export function ReaderView({
  bookId,
  fileUri,
  format,
  title,
  author,
  coverImage,
  rank,
  initialLocator,
  repository,
  paletteId,
  theme,
  controllerRef,
  onClose,
  onOpened,
  onSaveRank,
}: ReaderViewProps): JSX.Element {
  const { t, locale } = useT();
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;
  const [fileStatus, setFileStatus] = useState<FileStatus>('checking');
  const [isRelocating, setIsRelocating] = useState(false);
  const [webviewLoaded, setWebviewLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [loadKey, setLoadKey] = useState(0);
  const [sourceUri, setSourceUri] = useState(fileUri);
  const webviewRef = useRef<HTMLElement | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocatorRef = useRef<import('@clio-reader/domain').ReaderLocator | null>(null);
  const lastPercentRef = useRef<number>(0);
  const drainPromiseRef = useRef<Promise<void> | null>(null);
  const closingRef = useRef(false);
  const readerUrlRef = useRef<string | null>(null);
  const readerUrlKeyRef = useRef<string | null>(null);
  const readerUrlKey = `${sourceUri}|${format}|${loadKey}`;
  if (readerUrlKeyRef.current !== readerUrlKey) {
    readerUrlKeyRef.current = readerUrlKey;
    readerUrlRef.current = buildReaderUrl(sourceUri, format);
  }

  /* ----- Handler estable para did-finish-load ----- */
  const handleFinishLoadRef = useRef<(() => Promise<void>) | null>(null);

  /* ----- Sincronizar uri externa (relocalización persistida) ----- */
  useEffect(() => {
    setSourceUri(fileUri);
    setLoadError(null);
  }, [fileUri]);

  /* ----- Verificar existencia del archivo ----- */
  const checkFile = useCallback(async () => {
    setFileStatus('checking');
    try {
      const exists = await bridge.checkFileExists(sourceUri);
      setFileStatus(exists ? 'found' : 'not-found');
    } catch {
      setFileStatus('not-found');
    }
  }, [sourceUri]);

  useEffect(() => {
    checkFile();
  }, [checkFile]);

  /* ----- Cargar preferencias y progreso ----- */
  const loadPreferences = useCallback(async (): Promise<ReaderPreferences> => {
    try {
      const [globalPrefs, bookPrefs] = await Promise.all([
        repository.getGlobalPreferences(),
        repository.getBookPreferences(bookId),
      ]);
      return { ...globalPrefs, ...bookPrefs };
    } catch {
      return createDefaultPreferences();
    }
  }, [repository, bookId]);

  /* ----- Cargar progreso guardado ----- */
  const loadProgress = useCallback(async () => {
    try {
      return await repository.getProgress(bookId);
    } catch {
      return undefined;
    }
  }, [repository, bookId]);

  /* ----- Actualizar el handler del webview cuando cambian las dependencias ----- */
  useEffect(() => {
    handleFinishLoadRef.current = async (): Promise<void> => {
      try {
        const [
          preferences,
          fileData,
          existingNotes,
          existingHighlights,
          existingBookmarks,
          savedProgress,
        ] = await Promise.all([
          loadPreferences(),
          bridge.readFile(sourceUri),
          listNotesManaged(repository, bookId).catch(() => []),
          listHighlightsManaged(repository, bookId).catch(() => []),
          listBookmarksManaged(repository, bookId).catch(() => []),
          loadProgress(),
        ]);

        if (!fileData || fileData.byteLength === 0) {
          console.error('[reader] archivo leído está vacío o es inválido');
          return;
        }

        let binary = '';
        for (let i = 0; i < fileData.byteLength; i++) {
          binary += String.fromCharCode(fileData[i]!);
        }
        const b64 = btoa(binary);

        const notesData = existingNotes.map((n) => ({
          id: n.id,
          body: n.body,
          createdAt: n.createdAt,
          locator: JSON.stringify(n.locator),
          ...(n.selectedText !== undefined ? { selectedText: n.selectedText } : {}),
          ...(n.scope === 'book' ? { scope: 'book' as const } : {}),
        }));

        const highlightsData = existingHighlights.map((h) => ({
          id: h.id,
          color: h.color,
          locator: JSON.stringify(h.locatorStart),
          ...(h.selectedText !== undefined ? { selectedText: h.selectedText } : {}),
        }));

        const bookmarksData = existingBookmarks.map((b) => ({
          id: b.id,
          locator: JSON.stringify(b.locator),
          ...(b.label !== undefined ? { label: b.label } : {}),
          createdAt: b.createdAt,
        }));

        const initData = {
          locale,
          preferences,
          fileDataB64: b64,
          metadata: {
            bookId,
            title,
            author,
            coverImage: coverImage && coverImage.length < 500_000 ? coverImage : undefined,
            format,
            rank: rank ?? 0,
          },
          notes: notesData,
          highlights: highlightsData,
          bookmarks: bookmarksData,
        };
        const initCode = `window.__initFromHost(${JSON.stringify(initData)})`;

        const wv = webviewRef.current as unknown as {
          executeJavaScript: (code: string) => Promise<unknown>;
        } | null;
        const opened = await wv?.executeJavaScript(initCode);
        if (opened === false) {
          setLoadError(t('reader.error.unreadable'));
          return;
        }
        onOpenedRef.current?.();

        // Inject palette CSS variables into the webview
        const paletteCss = buildPaletteCss(paletteId, theme);
        await wv?.executeJavaScript(`window.__applyPalette(${JSON.stringify(paletteCss)})`);

        // Resume to saved position: note locator takes priority over saved progress
        if (wv) await goToLocator(wv, initialLocator, savedProgress?.locator);

        setLoadError(null);
        setWebviewLoaded(true);
        (webviewRef.current as HTMLElement | null)?.focus();
      } catch (err) {
        console.error('[reader] error inyectando datos en webview:', err);
        setLoadError(t('reader.loadContentFailed'));
      }
    };
  }, [
    loadPreferences,
    loadProgress,
    sourceUri,
    paletteId,
    theme,
    bookId,
    title,
    author,
    coverImage,
    format,
    repository,
    initialLocator,
    locale,
    t,
  ]);

  /* ----- Cleanup del listener en unmount ----- */
  useEffect(() => {
    return () => {
      const webview = webviewRef.current as
        | (HTMLElement & { removeEventListener: (event: string, handler: () => void) => void })
        | null;
      if (webview && handleFinishLoadRef.current) {
        webview.removeEventListener('did-finish-load', handleFinishLoadRef.current);
      }
    };
  }, []);

  /* ----- Helper: empujar notas actualizadas al webview ----- */
  const pushNotesToWebview = useCallback(
    async (wv: { executeJavaScript: (code: string) => Promise<unknown> }): Promise<void> => {
      const notes = await listNotesManaged(repository, bookId).catch(() => []);
      const notesData = notes.map((n) => ({
        id: n.id,
        body: n.body,
        createdAt: n.createdAt,
        locator: JSON.stringify(n.locator),
        ...(n.selectedText !== undefined ? { selectedText: n.selectedText } : {}),
        ...(n.scope === 'book' ? { scope: 'book' as const } : {}),
      }));
      await wv.executeJavaScript(
        `window.__updateNotes && window.__updateNotes(${JSON.stringify(notesData)})`,
      );
    },
    [repository, bookId],
  );

  /* ----- Helper: empujar resaltados actualizados al webview ----- */
  const pushHighlightsToWebview = useCallback(
    async (wv: { executeJavaScript: (code: string) => Promise<unknown> }): Promise<void> => {
      const highlights = await listHighlightsManaged(repository, bookId).catch(() => []);
      const highlightsData = highlights.map((h) => ({
        id: h.id,
        color: h.color,
        locator: JSON.stringify(h.locatorStart),
        ...(h.selectedText !== undefined ? { selectedText: h.selectedText } : {}),
      }));
      await wv.executeJavaScript(
        `window.__updateHighlights && window.__updateHighlights(${JSON.stringify(highlightsData)})`,
      );
    },
    [repository, bookId],
  );

  /* ----- Helper: empujar marcadores actualizados al webview ----- */
  const pushBookmarksToWebview = useCallback(
    async (wv: { executeJavaScript: (code: string) => Promise<unknown> }): Promise<void> => {
      const bookmarks = await listBookmarksManaged(repository, bookId).catch(() => []);
      const bookmarksData = bookmarks.map((b) => ({
        id: b.id,
        locator: JSON.stringify(b.locator),
        ...(b.label !== undefined ? { label: b.label } : {}),
        createdAt: b.createdAt,
      }));
      await wv.executeJavaScript(
        `window.__updateBookmarks && window.__updateBookmarks(${JSON.stringify(bookmarksData)})`,
      );
    },
    [repository, bookId],
  );

  type NoteQueueItem = {
    readonly key: string;
    readonly body: string;
    readonly locator: string;
    readonly selectedText?: string;
    readonly scope?: 'book';
  };
  type NoteUpdateItem = { readonly key: string; readonly noteId: string; readonly body: string };
  type HighlightQueueItem = {
    readonly key: string;
    readonly color: string;
    readonly locator: string;
    readonly selectedText?: string;
  };
  type BookmarkQueueItem = {
    readonly key: string;
    readonly locator: string;
    readonly label?: string;
  };

  /* ----- Drenar cola de notas + borrados pendientes del webview ----- */
  const drainNotes = useCallback((): Promise<void> => {
    if (drainPromiseRef.current) return drainPromiseRef.current;

    const run = (async (): Promise<void> => {
      const wv = webviewRef.current as unknown as {
        executeJavaScript: (code: string) => Promise<unknown>;
      } | null;
      if (!wv) return;

      try {
        const pendingDelete = (await wv.executeJavaScript('window.__pendingNoteDelete')) as
          string | null | undefined;
        if (pendingDelete) {
          try {
            await removeNoteManaged(repository, pendingDelete, bookId);
          } catch (err) {
            console.error('[reader] error eliminando nota:', err);
          }
          await wv.executeJavaScript('window.__pendingNoteDelete = null');
        }

        // Guardado en cola: procesa cada ítem y lo quita siempre (éxito o error)
        const queue = (await wv.executeJavaScript('window.__pendingNotes')) as
          NoteQueueItem[] | null | undefined;
        if (queue && queue.length > 0) {
          for (const item of queue) {
            try {
              const locator = JSON.parse(item.locator) as ReaderLocator;
              if (item.scope === 'book') {
                await createBookNoteManaged(repository, bookId, locator.format, item.body);
              } else {
                await createNoteManaged(repository, bookId, locator, item.body, {
                  ...(item.selectedText !== undefined ? { selectedText: item.selectedText } : {}),
                });
              }
              await wv.executeJavaScript('window.__noteSaved && window.__noteSaved()');
            } catch (err) {
              const message = err instanceof Error ? err.message : t('reader.noteSaveFailed');
              console.error('[reader] error guardando nota:', err);
              await wv.executeJavaScript(
                `window.__noteError && window.__noteError(${JSON.stringify(message)})`,
              );
            }
            await wv.executeJavaScript(
              `window.__pendingNotes = (window.__pendingNotes ?? []).filter((n) => n.key !== ${JSON.stringify(item.key)})`,
            );
          }
          await pushNotesToWebview(wv);
        }

        // Actualizaciones en cola
        const updateQueue = (await wv.executeJavaScript('window.__pendingNoteUpdates')) as
          NoteUpdateItem[] | null | undefined;
        if (updateQueue && updateQueue.length > 0) {
          for (const item of updateQueue) {
            try {
              await updateNoteManaged(repository, item.noteId, bookId, item.body);
              await wv.executeJavaScript('window.__noteSaved && window.__noteSaved()');
            } catch (err) {
              const message = err instanceof Error ? err.message : t('reader.noteUpdateFailed');
              console.error('[reader] error actualizando nota:', err);
              await wv.executeJavaScript(
                `window.__noteError && window.__noteError(${JSON.stringify(message)})`,
              );
            }
            await wv.executeJavaScript(
              `window.__pendingNoteUpdates = (window.__pendingNoteUpdates ?? []).filter((n) => n.key !== ${JSON.stringify(item.key)})`,
            );
          }
          await pushNotesToWebview(wv);
        }

        // Borrados de resaltados
        const pendingHighlightDeletes = (await wv.executeJavaScript(
          'window.__pendingHighlightDeletes',
        )) as string[] | null | undefined;
        if (pendingHighlightDeletes && pendingHighlightDeletes.length > 0) {
          for (const highlightId of pendingHighlightDeletes) {
            try {
              await removeHighlightManaged(repository, highlightId, bookId);
            } catch (err) {
              console.error('[reader] error eliminando resaltado:', err);
            }
          }
          await wv.executeJavaScript('window.__pendingHighlightDeletes = []');
          await pushHighlightsToWebview(wv);
        }

        // Resaltados en cola
        const highlightQueue = (await wv.executeJavaScript('window.__pendingHighlights')) as
          HighlightQueueItem[] | null | undefined;
        if (highlightQueue && highlightQueue.length > 0) {
          for (const item of highlightQueue) {
            try {
              const locator = JSON.parse(item.locator);
              await createHighlightManaged(repository, bookId, locator, item.color, {
                ...(item.selectedText !== undefined ? { selectedText: item.selectedText } : {}),
              });
              await wv.executeJavaScript('window.__highlightSaved && window.__highlightSaved()');
            } catch (err) {
              const message = err instanceof Error ? err.message : t('reader.highlightSaveFailed');
              console.error('[reader] error guardando resaltado:', err);
              await wv.executeJavaScript(
                `window.__highlightError && window.__highlightError(${JSON.stringify(message)})`,
              );
            }
            await wv.executeJavaScript(
              `window.__pendingHighlights = (window.__pendingHighlights ?? []).filter((h) => h.key !== ${JSON.stringify(item.key)})`,
            );
          }
          await pushHighlightsToWebview(wv);
        }

        // Borrados de marcadores
        const pendingBookmarkDeletes = (await wv.executeJavaScript(
          'window.__pendingBookmarkDeletes',
        )) as string[] | null | undefined;
        if (pendingBookmarkDeletes && pendingBookmarkDeletes.length > 0) {
          for (const bookmarkId of pendingBookmarkDeletes) {
            try {
              await removeBookmarkManaged(repository, bookmarkId, bookId);
            } catch (err) {
              console.error('[reader] error eliminando marcador:', err);
            }
          }
          await wv.executeJavaScript('window.__pendingBookmarkDeletes = []');
          await pushBookmarksToWebview(wv);
        }

        // Marcadores en cola
        const bookmarkQueue = (await wv.executeJavaScript('window.__pendingBookmarks')) as
          BookmarkQueueItem[] | null | undefined;
        if (bookmarkQueue && bookmarkQueue.length > 0) {
          for (const item of bookmarkQueue) {
            try {
              const locator = JSON.parse(item.locator);
              await createBookmarkManaged(repository, bookId, locator, {
                ...(item.label !== undefined ? { label: item.label } : {}),
              });
              await wv.executeJavaScript('window.__bookmarkSaved && window.__bookmarkSaved()');
            } catch (err) {
              const message = err instanceof Error ? err.message : t('reader.bookmarkSaveFailed');
              console.error('[reader] error guardando marcador:', err);
              await wv.executeJavaScript(
                `window.__bookmarkError && window.__bookmarkError(${JSON.stringify(message)})`,
              );
            }
            await wv.executeJavaScript(
              `window.__pendingBookmarks = (window.__pendingBookmarks ?? []).filter((b) => b.key !== ${JSON.stringify(item.key)})`,
            );
          }
          await pushBookmarksToWebview(wv);
        }
      } catch {
        // Ignorar errores transitorios del poll
      }
    })();

    drainPromiseRef.current = run;
    void run.finally(() => {
      drainPromiseRef.current = null;
    });
    return run;
  }, [repository, bookId, pushNotesToWebview, pushHighlightsToWebview, pushBookmarksToWebview, t]);

  /* ----- Polling: drenar cola de notas pendientes del webview ----- */
  useEffect(() => {
    if (!webviewLoaded) return;

    const interval = setInterval(() => {
      drainNotes().catch(() => {});
    }, 1000);

    return () => clearInterval(interval);
  }, [webviewLoaded, drainNotes]);

  /* ----- Sincronizar progreso con el webview (poll + debounce) ----- */
  const flushProgress = useCallback(async (): Promise<void> => {
    if (!lastLocatorRef.current) return;

    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }

    await updateProgress(repository, {
      bookId,
      locator: lastLocatorRef.current,
      percent: lastPercentRef.current,
    });
  }, [repository, bookId]);

  useEffect(() => {
    if (!webviewLoaded) return;

    const interval = setInterval(() => {
      const wv = webviewRef.current as unknown as {
        executeJavaScript: (code: string) => Promise<unknown>;
      } | null;
      if (!wv) return;

      void wv
        .executeJavaScript('window.__getCurrentLocator && window.__getCurrentLocator()')
        .then((result) => {
          if (typeof result !== 'string') return;
          try {
            const locator = JSON.parse(result) as import('@clio-reader/domain').ReaderLocator;
            lastLocatorRef.current = locator;
            lastPercentRef.current = locatorToPercent(locator);
          } catch {
            // Ignore invalid locator
          }
        })
        .catch(() => {});

      // Debounce save: reset timer on each tick
      if (progressTimerRef.current) {
        clearTimeout(progressTimerRef.current);
      }
      progressTimerRef.current = setTimeout(() => {
        progressTimerRef.current = null;
        void flushProgress().catch(() => {});
      }, 800);
    }, 1000);

    return () => clearInterval(interval);
  }, [webviewLoaded, flushProgress]);

  /* ----- Control desde App (enlaces clio://) ----- */
  useEffect(() => {
    if (!controllerRef) return;
    const controller: ReaderController = {
      flush: async () => {
        // Si ya había un drenaje en curso, el segundo recoge lo que llegó después.
        await drainNotes();
        await drainNotes();
        await flushProgress();
      },
      goTo: async (locator) => {
        const wv = webviewRef.current as unknown as ReaderWebview | null;
        if (!wv || !webviewLoaded) return false;
        await goToLocator(wv, locator);
        return true;
      },
    };
    controllerRef.current = controller;
    return () => {
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [controllerRef, drainNotes, flushProgress, webviewLoaded]);

  /* ----- Push rank updates al webview sin re-inicializar ----- */
  useEffect(() => {
    if (!webviewLoaded) return;
    const wv = webviewRef.current as unknown as {
      executeJavaScript: (code: string) => Promise<unknown>;
    } | null;
    if (!wv) return;
    const currentRank = rank ?? 0;
    void wv.executeJavaScript(`window.__updateRank && window.__updateRank(${currentRank})`);
  }, [webviewLoaded, rank]);

  /* ----- Callback ref: adjunta el listener inmediatamente al crear el elemento ----- */
  const webviewCallbackRef = useCallback((el: HTMLElement | null) => {
    const prevEl = webviewRef.current;

    if (prevEl && handleFinishLoadRef.current) {
      (
        prevEl as HTMLElement & {
          removeEventListener: (event: string, handler: () => void) => void;
        }
      ).removeEventListener('did-finish-load', handleFinishLoadRef.current);
    }

    webviewRef.current = el;

    if (el) {
      el.setAttribute('src', readerUrlRef.current ?? '');
      setWebviewLoaded(false);
      (
        el as HTMLElement & { addEventListener: (event: string, handler: () => void) => void }
      ).addEventListener('did-finish-load', handleFinishLoadRef.current!);
    }
  }, []);

  /* ----- Cerrar lector vía sentinel del webview + fallbacks de navegación ----- */
  useEffect(() => {
    const webview = webviewRef.current as
      | (HTMLElement & {
          addEventListener: (event: string, handler: (...args: unknown[]) => void) => void;
          removeEventListener: (event: string, handler: (...args: unknown[]) => void) => void;
        })
      | null;
    if (!webview) return;

    const CLOSE_SENTINEL = '__clio_back__';
    const RANK_SENTINEL = '__clio_rank__';
    const PREFERENCES_SENTINEL = '__clio_prefs__';

    const isBackNavigation = (url: unknown): boolean =>
      isHostRootNavigation(url, window.location.href);

    const openExternalLink = (url: string): void => {
      if (!isAllowedExternalUrl(url)) return;
      bridge.openExternal(url).catch((err) => {
        console.error('[reader] no se pudo abrir el enlace externo:', err);
      });
    };

    const closeOnce = (): void => {
      if (closingRef.current) return;
      closingRef.current = true;
      onClose();
    };

    const handleCloseFromSentinel = (): void => {
      if (closingRef.current) return;
      closeOnce();
      // Flush progress + drain notes (fire-and-forget, repo stays valid)
      void flushProgress()
        .then(() => drainNotes())
        .catch(() => {});
    };

    const handleConsoleMessage = (event: unknown): void => {
      const message = (event as { message?: string } | null)?.message ?? '';
      if (message === CLOSE_SENTINEL) handleCloseFromSentinel();
      if (message.startsWith(OPEN_URL_SENTINEL)) {
        openExternalLink(message.slice(OPEN_URL_SENTINEL.length));
        return;
      }
      if (message.startsWith(RANK_SENTINEL)) {
        try {
          const payload = JSON.parse(message.slice(RANK_SENTINEL.length)) as { rank: number };
          onSaveRank?.(payload.rank);
        } catch {
          /* ignore */
        }
      }
      if (message.startsWith(PREFERENCES_SENTINEL)) {
        try {
          const preferences = JSON.parse(
            message.slice(PREFERENCES_SENTINEL.length),
          ) as ReaderPreferences;
          repository.saveGlobalPreferences(preferences).catch((err) => {
            console.error('[reader] error guardando preferencias:', err);
          });
        } catch {
          /* ignore */
        }
      }
    };

    const handleWillNavigate = (event: unknown): void => {
      const nav = event as { url?: string } | undefined;
      if (isBackNavigation(nav?.url)) closeOnce();
    };

    const handleNavigate = (...args: unknown[]): void => {
      const event = args[0] as { href?: string } | undefined;
      if (isBackNavigation(event?.href)) closeOnce();
    };

    const handleFailLoad = (...args: unknown[]): void => {
      const fail = args[0] as
        { errorCode?: number; errorDescription?: string; isMainFrame?: boolean } | undefined;
      if (!fail) return;
      if (fail.errorCode === -3) return;
      if (fail.isMainFrame === false) return;
      console.error('[reader] did-fail-load:', fail.errorCode, fail.errorDescription);
      setLoadError(fail.errorDescription || t('reader.loadFailed'));
    };

    webview.addEventListener('console-message', handleConsoleMessage);
    webview.addEventListener('will-navigate', handleWillNavigate);
    webview.addEventListener('did-navigate', handleNavigate);
    webview.addEventListener('did-fail-load', handleFailLoad);
    return () => {
      webview.removeEventListener('console-message', handleConsoleMessage);
      webview.removeEventListener('will-navigate', handleWillNavigate);
      webview.removeEventListener('did-navigate', handleNavigate);
      webview.removeEventListener('did-fail-load', handleFailLoad);
    };
  }, [
    onClose,
    onSaveRank,
    drainNotes,
    flushProgress,
    webviewLoaded,
    fileStatus,
    repository,
    loadKey,
    t,
  ]);

  /* ----- Guardar progreso al cerrar la ventana ----- */
  useEffect(() => {
    const handleBeforeUnload = (): void => {
      if (progressTimerRef.current) {
        clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }

      if (lastLocatorRef.current !== null) {
        updateProgress(repository, {
          bookId,
          locator: lastLocatorRef.current,
          percent: lastPercentRef.current,
        }).catch(() => {});
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [repository, bookId]);

  /* ----- Relocalizar archivo ----- */
  const handleRelocate = useCallback(async () => {
    setIsRelocating(true);
    try {
      const fileSource = await bridge.pickFile();
      if (!fileSource) return;
      const book = await repository.getBook(bookId);
      if (book) {
        await repository.upsertBook({ ...book, uri: fileSource.uri });
      }
      setLoadError(null);
      setSourceUri(fileSource.uri);
    } catch (err) {
      console.error('[reader] error reubicando archivo:', err);
    } finally {
      setIsRelocating(false);
    }
  }, [repository, bookId]);

  /* ----- Reintentar carga del webview ----- */
  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setWebviewLoaded(false);
    setLoadKey((key) => key + 1);
  }, []);

  /* ----- Construir URL del reader ----- */
  const readerUrl = readerUrlRef.current ?? buildReaderUrl(sourceUri, format);

  /* ----- Renderizado ----- */
  return (
    <div style={styles.container}>
      {fileStatus === 'checking' && <LoadingState />}
      {fileStatus === 'not-found' && (
        <FileNotFoundState
          fileUri={sourceUri}
          onRelocate={handleRelocate}
          onClose={onClose}
          isRelocating={isRelocating}
        />
      )}
      {fileStatus === 'found' && (
        <>
          <webview
            key={loadKey}
            ref={webviewCallbackRef}
            src={readerUrl}
            style={styles.webview}
            partition="persist:reader"
          />
          {loadError ? (
            <LoadErrorState
              message={loadError}
              onRetry={handleRetryLoad}
              onClose={onClose}
              onReport={() => setFeedbackOpen(true)}
            />
          ) : (
            !webviewLoaded && (
              <div
                style={styles.loadingOverlay}
                role="status"
                aria-busy="true"
                aria-label={t('reader.openingAria')}
              >
                <div style={styles.spinner} aria-hidden="true" />
                <p style={styles.loadingText}>{t('reader.opening')}</p>
              </div>
            )
          )}
        </>
      )}
      <FeedbackPanel
        open={feedbackOpen}
        area="reader"
        initialCategory="bug"
        documentFormat={toFeedbackDocumentFormat(format)}
        onClose={() => setFeedbackOpen(false)}
      />
    </div>
  );
}

function toFeedbackDocumentFormat(format: string): FeedbackDocumentFormat | undefined {
  if (format === 'md') return 'markdown';
  if (format === 'epub' || format === 'pdf' || format === 'cbz') return format;
  return undefined;
}

/* ==========================================================================
   Subcomponentes
   ========================================================================== */

function LoadingState(): JSX.Element {
  const { t } = useT();
  return (
    <div style={styles.loadingOverlay}>
      <div style={styles.spinner} aria-hidden="true" />
      <p style={styles.loadingText}>{t('reader.checking')}</p>
    </div>
  );
}

interface FileNotFoundStateProps {
  readonly fileUri: string;
  readonly onRelocate: () => void;
  readonly onClose: () => void;
  readonly isRelocating: boolean;
}

function useEscapeKey(onEscape: () => void): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onEscape]);
}

function FileNotFoundState({
  fileUri,
  onRelocate,
  onClose,
  isRelocating,
}: FileNotFoundStateProps): JSX.Element {
  const { t } = useT();
  useEscapeKey(onClose);
  return (
    <div style={styles.stateContainer}>
      <svg
        width="40"
        height="40"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#6a657a"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <p style={styles.errorTitle}>{t('reader.fileNotFound')}</p>
      <p style={styles.errorDetail}>{t('reader.fileNotFoundDetail')}</p>
      <p style={styles.errorPath}>{fileUri}</p>
      <p style={styles.errorHint}>{t('reader.fileNotFoundHint')}</p>
      <div style={styles.errorActions}>
        <button
          style={styles.relocateButton}
          onClick={onRelocate}
          disabled={isRelocating}
          aria-label={t('reader.relocateAria')}
        >
          {isRelocating ? t('reader.relocating') : t('reader.relocate')}
        </button>
        <button style={styles.secondaryButton} onClick={onClose}>
          {t('reader.backToLibrary')}
        </button>
      </div>
    </div>
  );
}

interface LoadErrorStateProps {
  readonly message: string;
  readonly onRetry: () => void;
  readonly onClose: () => void;
  readonly onReport: () => void;
}

function LoadErrorState({ message, onRetry, onClose, onReport }: LoadErrorStateProps): JSX.Element {
  const { t } = useT();
  return (
    <div style={styles.stateContainer} role="alert">
      <svg
        width="40"
        height="40"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#6a657a"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <p style={styles.errorTitle}>{t('reader.errorTitle')}</p>
      <p style={styles.errorDetail}>{message}</p>
      <div style={styles.errorActions}>
        <button style={styles.relocateButton} onClick={onRetry}>
          {t('reader.retry')}
        </button>
        <button style={styles.secondaryButton} onClick={onClose}>
          {t('reader.backToLibrary')}
        </button>
        <button style={styles.secondaryButton} onClick={onReport}>
          {t('reader.reportProblem')}
        </button>
      </div>
    </div>
  );
}

/* ==========================================================================
   Estilos
   ========================================================================== */

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    background: 'var(--ink-950)',
    fontFamily: '"Hanken Grotesk", system-ui, sans-serif',
    position: 'relative',
  },
  webview: {
    flex: 1,
    border: 'none',
  },
  loadingOverlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    background: 'var(--ink-950)',
    zIndex: 10,
  },
  spinner: {
    width: 36,
    height: 36,
    border: '3px solid var(--line)',
    borderTopColor: 'var(--gold)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: {
    fontSize: 15,
    color: 'var(--tx-lo)',
    letterSpacing: '.01em',
  },
  stateContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    gap: 16,
    padding: 24,
    textAlign: 'center',
    background: 'var(--ink-950)',
    color: 'var(--tx-lo)',
  },
  errorTitle: {
    fontFamily: '"Fraunces", serif',
    fontSize: 18,
    fontWeight: 600,
    color: 'var(--tx-hi)',
    margin: 0,
  },
  errorDetail: {
    fontSize: 14,
    color: 'var(--tx-lo)',
    margin: 0,
  },
  errorPath: {
    fontSize: 13,
    fontFamily: 'monospace',
    color: 'var(--tx)',
    background: 'var(--ink-850)',
    padding: '8px 12px',
    borderRadius: 8,
    border: '1px solid var(--line)',
    wordBreak: 'break-all',
    margin: 0,
  },
  errorHint: {
    fontSize: 13,
    color: 'var(--tx-faint)',
    margin: 0,
  },
  relocateButton: {
    padding: '10px 20px',
    background: 'linear-gradient(180deg, var(--gold-bright), var(--gold))',
    color: 'var(--on-gold)',
    border: 'none',
    borderRadius: 10,
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    marginTop: 8,
    fontFamily: 'inherit',
  },
  errorActions: {
    display: 'flex',
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  secondaryButton: {
    padding: '10px 20px',
    background: 'transparent',
    color: 'var(--tx-hi)',
    border: '1px solid var(--line)',
    borderRadius: 10,
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    marginTop: 8,
    fontFamily: 'inherit',
  },
};
