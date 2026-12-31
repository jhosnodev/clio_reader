import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  BackHandler,
  Linking,
} from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import readerHtmlAsset from '../../assets/reader.html';
import {
  updateProgress,
  getBookPreferences,
  getGlobalPreferences,
  type LibraryRepository,
} from '@clio-reader/library';
import {
  listBookmarksManaged,
  listHighlightsManaged,
  listNotesManaged,
} from '@clio-reader/annotations';
import {
  createDefaultPreferences,
  normalizeRank,
  type FeedbackDocumentFormat,
  type PaletteMode,
  type Rank,
  type ReaderLocator,
  type ReaderPreferences,
} from '@clio-reader/domain';
import { buildPaletteCss } from '@clio-reader/themes';
import {
  getResumePositionOrder,
  getResumePageScroll,
  getResumeScrollRatio,
  locatorToPercent,
  parseLocator,
} from '@clio-reader/reader-core';
import type { MobileBridge } from '../bridges/mobile-bridge';
import { getLocale, type MessageKey } from '@clio-reader/i18n';
import { useT } from '../i18n';
import { interpretMessage, CLOSE_SENTINEL } from '../reader/host-messages';
import { resolveReaderHtmlUri } from '../reader/reader-asset';
import {
  buildDrainCleanupScript,
  buildDrainPostScript,
  buildUpdatesPushScript,
  isDrainPayload,
  processDrainPayload,
  toBookmarksView,
  toHighlightsView,
  toNotesView,
} from '../reader/drain';
import { FeedbackPanel } from '../components/FeedbackPanel';

function toFeedbackDocumentFormat(format: string): FeedbackDocumentFormat | undefined {
  if (format === 'md') return 'markdown';
  if (format === 'epub' || format === 'pdf' || format === 'cbz') return format;
  return undefined;
}

interface ReaderScreenProps {
  bookId: string;
  fileUri: string;
  format: string;
  title: string;
  author?: string | undefined;
  coverImage?: string | undefined;
  rank?: number | undefined;
  initialLocator?: string | undefined;
  bridge: MobileBridge;
  repository: LibraryRepository;
  paletteId: string;
  paletteMode: PaletteMode;
  onClose: () => void;
}

interface HostInitData {
  locale?: string | undefined;
  preferences: ReaderPreferences;
  fileDataB64: string;
  metadata: {
    bookId: string;
    title: string;
    author?: string | undefined;
    coverImage?: string | undefined;
    format: string;
    rank: number;
  };
  notes: readonly unknown[];
  highlights: readonly unknown[];
  bookmarks: readonly unknown[];
}

const PROGRESS_POLL_MS = 2000;
const PROGRESS_DEBOUNCE_MS = 800;
const DRAIN_POLL_MS = 1000;

function buildHostParamsScript(fileUri: string, format: string): string {
  return `
    window.__clioHostParams = ${JSON.stringify({ uri: fileUri, format })};
    (function () {
      var orig = console.log;
      console.log = function () {
        try {
          var m = Array.prototype.map.call(arguments, function (a) { return String(a); }).join(' ');
          if (m.indexOf('__clio_') === 0 && window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ __clio: true, message: m }));
          }
        } catch (e) {}
        return orig.apply(console, arguments);
      };
    })();
    true;
  `;
}

export function ReaderScreen({
  bookId,
  fileUri,
  format,
  title,
  author,
  coverImage,
  rank,
  initialLocator,
  bridge,
  repository,
  paletteId,
  paletteMode,
  onClose,
}: ReaderScreenProps): JSX.Element {
  const { t } = useT();
  const webViewRef = useRef<WebView>(null);
  const [readerUri, setReaderUri] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<MessageKey | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const initializedRef = useRef(false);
  const closingRef = useRef(false);
  const lastLocatorRef = useRef<ReaderLocator | null>(null);
  const lastPercentRef = useRef<number>(0);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drainChainRef = useRef<Promise<void>>(Promise.resolve());
  const drainDoneResolverRef = useRef<(() => void) | null>(null);
  const webviewReadyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    resolveReaderHtmlUri(readerHtmlAsset)
      .then((localUri) => {
        if (cancelled) return;
        setReaderUri(localUri);
      })
      .catch((err) => {
        console.warn('[mobile] resolveReaderHtmlUri error:', err);
        if (!cancelled) setLoadError('reader.loadFailed');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveProgressNow = useCallback(async (): Promise<void> => {
    const locator = lastLocatorRef.current;
    if (!locator) return;
    try {
      await updateProgress(repository, {
        bookId,
        locator,
        percent: locatorToPercent(locator),
      });
    } catch {
      /* progreso best-effort */
    }
  }, [bookId, repository]);

  const scheduleSaveProgress = useCallback((): void => {
    if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    progressTimerRef.current = setTimeout(() => {
      progressTimerRef.current = null;
      void saveProgressNow();
    }, PROGRESS_DEBOUNCE_MS);
  }, [saveProgressNow]);

  const requestLocator = useCallback((): void => {
    webViewRef.current?.injectJavaScript(
      "window.ReactNativeWebView.postMessage(JSON.stringify({ __clio: 'locator', value: (window.__getCurrentLocator && window.__getCurrentLocator()) || null })); true;",
    );
  }, []);

  const saveRank = useCallback(
    async (rank: Rank): Promise<void> => {
      try {
        const book = await repository.getBook(bookId);
        if (book) await repository.upsertBook({ ...book, rank });
      } catch (err) {
        console.warn('[mobile] error guardando rank:', err);
      }
    },
    [bookId, repository],
  );

  const savePreferences = useCallback(
    async (preferences: ReaderPreferences): Promise<void> => {
      try {
        await repository.saveGlobalPreferences(preferences);
      } catch (err) {
        console.warn('[mobile] error guardando preferencias:', err);
      }
    },
    [repository],
  );

  const drainAnnotations = useCallback(async (): Promise<void> => {
    if (!webviewReadyRef.current) return;
    try {
      webViewRef.current?.injectJavaScript(buildDrainPostScript());
    } catch {
      /* poll transitorio */
    }
    await drainChainRef.current;
  }, []);

  const handleClose = useCallback((): void => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (progressTimerRef.current) {
      clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }

    const drainDone = new Promise<void>((resolve) => {
      drainDoneResolverRef.current = resolve;
    });
    const timeout = setTimeout(() => {
      const resolver = drainDoneResolverRef.current;
      drainDoneResolverRef.current = null;
      resolver?.();
    }, 1500);

    void saveProgressNow()
      .then(() => {
        if (!webviewReadyRef.current) return;
        webViewRef.current?.injectJavaScript(buildDrainPostScript());
        return drainDone;
      })
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timeout);
        drainDoneResolverRef.current = null;
        onClose();
      });
  }, [onClose, saveProgressNow]);

  const handleDrainMessage = useCallback(
    (payload: unknown): void => {
      if (!isDrainPayload(payload)) return;
      const drainPayload = payload;
      drainChainRef.current = drainChainRef.current
        .then(async () => {
          const result = await processDrainPayload(drainPayload, repository, bookId);
          webViewRef.current?.injectJavaScript(buildDrainCleanupScript(result));

          const anyWork =
            result.noteKeysProcessed.length > 0 ||
            result.noteUpdateKeysProcessed.length > 0 ||
            result.highlightKeysProcessed.length > 0 ||
            result.bookmarkKeysProcessed.length > 0 ||
            result.highlightDeletesProcessed.length > 0 ||
            result.bookmarkDeletesProcessed.length > 0 ||
            result.noteDeleteProcessed !== null;

          if (anyWork) {
            const [notes, highlights, bookmarks] = await Promise.all([
              listNotesManaged(repository, bookId).catch(() => []),
              listHighlightsManaged(repository, bookId).catch(() => []),
              listBookmarksManaged(repository, bookId).catch(() => []),
            ]);
            webViewRef.current?.injectJavaScript(
              buildUpdatesPushScript({
                notes: toNotesView(notes),
                highlights: toHighlightsView(highlights),
                bookmarks: toBookmarksView(bookmarks),
              }),
            );
          }

          const resolver = drainDoneResolverRef.current;
          if (resolver) {
            drainDoneResolverRef.current = null;
            resolver();
          }
        })
        .catch((err) => {
          console.warn('[mobile] error drenando anotaciones:', err);
          const resolver = drainDoneResolverRef.current;
          if (resolver) {
            drainDoneResolverRef.current = null;
            resolver();
          }
        });
    },
    [bookId, repository],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent): void => {
      let data: unknown;
      try {
        data = JSON.parse(event.nativeEvent.data) as unknown;
      } catch {
        return;
      }

      if (isDrainPayload(data)) {
        handleDrainMessage(data);
        return;
      }

      const message = interpretMessage(data);
      if (!message) return;

      switch (message.type) {
        case 'locator': {
          const locator = parseLocator(message.value ?? undefined);
          if (locator) {
            lastLocatorRef.current = locator;
            lastPercentRef.current = locatorToPercent(locator);
            scheduleSaveProgress();
          }
          break;
        }
        case 'close':
          handleClose();
          break;
        case 'rank':
          void saveRank(normalizeRank(message.rank));
          break;
        case 'preferences':
          void savePreferences(message.preferences);
          break;
        case 'openUrl':
          Linking.openURL(message.url).catch((err: unknown) => {
            console.warn('[reader] no se pudo abrir el enlace externo:', err);
          });
          break;
      }
    },
    [handleClose, handleDrainMessage, savePreferences, saveRank, scheduleSaveProgress],
  );

  const handleLoadEnd = useCallback(async (): Promise<void> => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    try {
      const [globalPrefs, bookPrefs, fileDataB64, savedProgress, notes, highlights, bookmarks] =
        await Promise.all([
          getGlobalPreferences(repository),
          getBookPreferences(repository, bookId),
          bridge.readFileBase64(fileUri),
          repository.getProgress(bookId),
          listNotesManaged(repository, bookId).catch(() => []),
          listHighlightsManaged(repository, bookId).catch(() => []),
          listBookmarksManaged(repository, bookId).catch(() => []),
        ]);

      const preferences: ReaderPreferences = {
        ...createDefaultPreferences(),
        ...globalPrefs,
        ...bookPrefs,
      };

      const locale = getLocale();

      const initData: HostInitData = {
        locale,
        preferences,
        fileDataB64,
        metadata: {
          bookId,
          title,
          author,
          coverImage: coverImage && coverImage.length < 500_000 ? coverImage : undefined,
          format,
          rank: rank ?? 0,
        },
        notes: toNotesView(notes),
        highlights: toHighlightsView(highlights),
        bookmarks: toBookmarksView(bookmarks),
      };

      webviewReadyRef.current = true;

      const noteLocator = parseLocator(initialLocator);
      const savedLocator = savedProgress?.locator;
      const resumeOrder = getResumePositionOrder(noteLocator ?? undefined, savedLocator);
      let resumeJs = '';
      if (typeof resumeOrder === 'number') {
        const ratio = getResumeScrollRatio(noteLocator ?? savedLocator) ?? null;
        resumeJs = `if (window.__goToChapter) { window.__goToChapter(${resumeOrder}, ${JSON.stringify(ratio)}, ${JSON.stringify(initialLocator ?? null)}); }`;
      } else if (
        savedLocator &&
        (savedLocator.format === 'pdf' || savedLocator.format === 'cbz') &&
        typeof savedLocator.page === 'number'
      ) {
        resumeJs = `if (window.__goToPage) { window.__goToPage(${savedLocator.page}, ${JSON.stringify(getResumePageScroll(savedLocator) ?? null)}); }`;
      }

      const paletteCss = buildPaletteCss(paletteId, paletteMode);

      webViewRef.current?.injectJavaScript(
        `(function () {
          if (window.__applyPalette) window.__applyPalette(${JSON.stringify(paletteCss)});
          var p = window.__initFromHost(${JSON.stringify(initData)});
          var chain = Promise.resolve(p);
          if (${resumeJs ? 'true' : 'false'}) {
            chain = chain.then(function () { ${resumeJs} });
          }
          chain.catch(function () {});
          return true;
        })(); true;`,
      );
    } catch {
      setLoadError('reader.loadContentFailed');
    }
  }, [
    bookId,
    bridge,
    coverImage,
    fileUri,
    format,
    initialLocator,
    paletteId,
    paletteMode,
    rank,
    repository,
    title,
    author,
  ]);

  useEffect(() => {
    if (!readerUri) return;
    const interval = setInterval(requestLocator, PROGRESS_POLL_MS);
    return () => clearInterval(interval);
  }, [readerUri, requestLocator]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (closingRef.current) return true;
      const webView = webViewRef.current;
      if (!webviewReadyRef.current || !webView) {
        handleClose();
        return true;
      }
      webView.injectJavaScript(
        `if (window.__clioHandleBack) { window.__clioHandleBack(); } else { console.log(${JSON.stringify(CLOSE_SENTINEL)}); } true;`,
      );
      return true;
    });
    return () => subscription.remove();
  }, [handleClose]);

  useEffect(() => {
    if (!readerUri) return;
    const interval = setInterval(() => {
      if (closingRef.current || !webviewReadyRef.current) return;
      void drainAnnotations();
    }, DRAIN_POLL_MS);
    return () => clearInterval(interval);
  }, [readerUri, drainAnnotations]);

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    };
  }, []);

  // La uri/format llegan por `window.__clioHostParams` (inyectado antes del
  // contenido); no añadimos query al `file://` para evitar fallos de resolución.
  const sourceUri = readerUri;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleClose}>
          <Text style={styles.backButtonText}>← {t('library.tab.library')}</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.spacer} />
      </View>
      <View style={styles.content}>
        {loadError ? (
          <View style={styles.centered}>
            <Text style={styles.errorText}>{t(loadError)}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={handleClose}>
              <Text style={styles.retryButtonText}>{t('reader.back')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.reportButton}
              onPress={() => setFeedbackOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('reader.reportProblem')}
            >
              <Text style={styles.reportButtonText}>{t('reader.reportProblem')}</Text>
            </TouchableOpacity>
          </View>
        ) : sourceUri ? (
          <WebView
            ref={webViewRef}
            source={{ uri: sourceUri }}
            originWhitelist={['*']}
            allowFileAccess
            allowFileAccessFromFileURLs
            javaScriptEnabled
            injectedJavaScriptBeforeContentLoaded={buildHostParamsScript(fileUri, format)}
            onLoadEnd={handleLoadEnd}
            onMessage={handleMessage}
            style={styles.webview}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.centered}>
                <ActivityIndicator color="#c9a24b" />
                <Text style={styles.loadingText}>{t('reader.loading')}</Text>
              </View>
            )}
          />
        ) : (
          <View style={styles.centered}>
            <ActivityIndicator color="#c9a24b" />
          </View>
        )}
      </View>
      <FeedbackPanel
        visible={feedbackOpen}
        area="reader"
        initialCategory="bug"
        documentFormat={toFeedbackDocumentFormat(format)}
        onClose={() => setFeedbackOpen(false)}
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
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  backButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  backButtonText: {
    fontSize: 15,
    color: '#c9a24b',
    fontWeight: '600',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '500',
    color: '#efe9dd',
    marginHorizontal: 8,
  },
  spacer: {
    width: 84,
  },
  content: {
    flex: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: '#100f18',
  },
  centered: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#100f18',
  },
  loadingText: {
    fontSize: 14,
    color: '#8b8598',
  },
  errorText: {
    fontSize: 15,
    color: '#e8b4b4',
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#c9a24b',
    borderRadius: 10,
  },
  retryButtonText: {
    color: '#100f18',
    fontWeight: '600',
  },
  reportButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#221f33',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 10,
  },
  reportButtonText: {
    color: '#efe9dd',
    fontWeight: '600',
  },
});
