import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Book, ReaderLocator } from '@clio-reader/domain';
import {
  annotationPositionKey,
  createBookNoteManaged,
  formatLocatorLabel,
  listBookmarksManaged,
  listHighlightsManaged,
  listNotesManaged,
  removeBookmarkManaged,
  removeHighlightManaged,
  removeNoteManaged,
  updateNoteManaged,
} from '@clio-reader/annotations';
import type { LibraryRepository } from '@clio-reader/library';
import { formatDate } from '@clio-reader/i18n';
import { FilterChips } from '../components/FilterChips';
import { GeneralNoteModal } from '../components/GeneralNoteModal';
import { LibraryTabs, type LibraryTab } from '../components/LibraryTabs';
import { useT } from '../i18n';

interface AnnotationItem {
  readonly id: string;
  readonly kind: 'note' | 'highlight' | 'bookmark';
  readonly bookId: string;
  readonly bookTitle: string;
  readonly body: string;
  readonly locatorJson: string;
  readonly locator: ReaderLocator;
  readonly createdAt: number;
  readonly preview: string;
  readonly general: boolean;
}

interface NotesScreenProps {
  readonly books: readonly Book[];
  readonly repository: LibraryRepository;
  readonly tab: LibraryTab;
  readonly onTabChange: (tab: LibraryTab) => void;
  readonly onOpenBook: (book: Book, initialLocator?: string) => void;
}

async function loadAnnotations(
  repository: LibraryRepository,
  books: readonly Book[],
): Promise<AnnotationItem[]> {
  const titleById = new Map(books.map((b) => [b.id, b.title]));
  const items: AnnotationItem[] = [];

  await Promise.all(
    books.map(async (book) => {
      const [notes, highlights, bookmarks] = await Promise.all([
        listNotesManaged(repository, book.id).catch(() => []),
        listHighlightsManaged(repository, book.id).catch(() => []),
        listBookmarksManaged(repository, book.id).catch(() => []),
      ]);
      const bookTitle = book.title;
      for (const n of notes) {
        items.push({
          id: `note-${n.id}`,
          kind: 'note',
          bookId: book.id,
          bookTitle,
          body: n.body,
          locatorJson: JSON.stringify(n.locator),
          locator: n.locator,
          createdAt: n.createdAt,
          preview: n.selectedText ?? n.body,
          general: n.scope === 'book',
        });
      }
      for (const h of highlights) {
        items.push({
          id: `highlight-${h.id}`,
          kind: 'highlight',
          bookId: book.id,
          bookTitle,
          body: h.note ?? '',
          locatorJson: JSON.stringify(h.locatorStart),
          locator: h.locatorStart,
          createdAt: h.createdAt,
          preview: h.selectedText ?? h.note ?? '',
          general: false,
        });
      }
      for (const b of bookmarks) {
        items.push({
          id: `bookmark-${b.id}`,
          kind: 'bookmark',
          bookId: book.id,
          bookTitle: titleById.get(b.bookId) ?? bookTitle,
          body: b.label ?? '',
          locatorJson: JSON.stringify(b.locator),
          locator: b.locator,
          createdAt: b.createdAt,
          preview: b.label ?? '',
          general: false,
        });
      }
    }),
  );

  return items.sort((a, b) => b.createdAt - a.createdAt);
}

type NotesSort = 'date-desc' | 'date-asc' | 'position';

function stripIdPrefix(id: string): string {
  const idx = id.indexOf('-');
  return idx >= 0 ? id.slice(idx + 1) : id;
}

export function NotesScreen({
  books,
  repository,
  tab,
  onTabChange,
  onOpenBook,
}: NotesScreenProps): JSX.Element {
  const { t, tp, locale } = useT();
  const [items, setItems] = useState<AnnotationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterKind, setFilterKind] = useState<'all' | 'note' | 'highlight' | 'bookmark'>('all');
  const [sortOrder, setSortOrder] = useState<NotesSort>('date-desc');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [editingGeneral, setEditingGeneral] = useState<AnnotationItem | null>(null);
  const [creatingGeneralFor, setCreatingGeneralFor] = useState<Book | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const loaded = await loadAnnotations(repository, books);
      setItems(loaded);
    } catch (err) {
      console.warn('[mobile] error cargando anotaciones:', err);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [repository, books]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isBookmarksTab = tab === 'bookmarks';

  const visible = useMemo(() => {
    let list = bookFilter === 'all' ? items : items.filter((i) => i.bookId === bookFilter);
    if (isBookmarksTab) {
      list = list.filter((i) => i.kind === 'bookmark');
    } else if (filterKind === 'all') {
      list = list.filter((i) => i.kind !== 'bookmark');
    } else {
      list = list.filter((i) => i.kind === filterKind);
    }
    return [...list].sort((a, b) => {
      if (sortOrder === 'position' && !isBookmarksTab) {
        const byBook = a.bookTitle.localeCompare(b.bookTitle);
        if (byBook !== 0) return byBook;
        return annotationPositionKey(a.locator) - annotationPositionKey(b.locator);
      }
      return sortOrder === 'date-asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    });
  }, [items, filterKind, sortOrder, isBookmarksTab, bookFilter]);

  const bookOptions = useMemo(() => {
    const withItems = new Set(
      items
        .filter((i) => (isBookmarksTab ? i.kind === 'bookmark' : i.kind !== 'bookmark'))
        .map((i) => i.bookId),
    );
    return books
      .filter((b) => withItems.has(b.id) || b.id === bookFilter)
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [books, items, isBookmarksTab, bookFilter]);

  const selectedBook = books.find((b) => b.id === bookFilter) ?? null;

  const summary = useMemo(() => {
    if (!selectedBook || isBookmarksTab) return null;
    const own = items.filter((i) => i.bookId === selectedBook.id);
    return t('library.notes.summary', {
      notes: tp('library.notes.count', own.filter((i) => i.kind === 'note').length),
      highlights: tp('library.highlights.count', own.filter((i) => i.kind === 'highlight').length),
      book: selectedBook.title,
    });
  }, [items, selectedBook, isBookmarksTab, t, tp]);

  const shown = visible;

  const handleDelete = useCallback(
    (item: AnnotationItem): void => {
      const label =
        item.kind === 'note'
          ? t('library.thisNote')
          : item.kind === 'highlight'
            ? t('library.thisHighlight')
            : t('library.thisBookmark');
      Alert.alert(t('app.delete'), t('library.deleteItemConfirm', { what: label }), [
        { text: t('app.cancel'), style: 'cancel' },
        {
          text: t('app.delete'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const rawId = stripIdPrefix(item.id);
              try {
                if (item.kind === 'note') {
                  await removeNoteManaged(repository, rawId, item.bookId);
                } else if (item.kind === 'highlight') {
                  await removeHighlightManaged(repository, rawId, item.bookId);
                } else {
                  await removeBookmarkManaged(repository, rawId, item.bookId);
                }
                setItems((prev) => prev.filter((i) => i.id !== item.id));
              } catch (err) {
                console.warn('[mobile] error eliminando anotación:', err);
              }
            })();
          },
        },
      ]);
    },
    [repository, t],
  );

  const handleOpen = useCallback(
    (item: AnnotationItem): void => {
      if (item.general) {
        setEditingGeneral(item);
        return;
      }
      const book = books.find((b) => b.id === item.bookId);
      if (book) onOpenBook(book, item.locatorJson);
    },
    [books, onOpenBook],
  );

  const handleSaveGeneral = useCallback(
    async (body: string): Promise<boolean> => {
      if (!editingGeneral) return false;
      try {
        await updateNoteManaged(
          repository,
          stripIdPrefix(editingGeneral.id),
          editingGeneral.bookId,
          body,
        );
        setItems((prev) =>
          prev.map((i) => (i.id === editingGeneral.id ? { ...i, body, preview: body } : i)),
        );
        return true;
      } catch (err) {
        console.warn('[mobile] error actualizando nota general:', err);
        Alert.alert(t('library.notes.general.saveFailed'));
        return false;
      }
    },
    [editingGeneral, repository, t],
  );

  const handleCreateGeneral = useCallback(
    async (body: string): Promise<boolean> => {
      if (!creatingGeneralFor) return false;
      try {
        await createBookNoteManaged(
          repository,
          creatingGeneralFor.id,
          creatingGeneralFor.format,
          body,
        );
        await reload();
        return true;
      } catch (err) {
        console.warn('[mobile] error guardando nota general:', err);
        Alert.alert(t('library.notes.general.saveFailed'));
        return false;
      }
    },
    [creatingGeneralFor, reload, repository, t],
  );

  const kindLabel = (item: AnnotationItem): string =>
    item.general
      ? t('library.notes.general.badge')
      : item.kind === 'note'
        ? t('library.kind.note')
        : item.kind === 'highlight'
          ? t('library.notes.highlightLabel')
          : t('library.kind.bookmark');

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>
            {isBookmarksTab ? t('library.bookmarks.title') : t('library.notes.titleFull')}
          </Text>
          <Text style={styles.sub}>
            {isBookmarksTab
              ? t('library.bookmarks.subtitle')
              : (summary ?? t('library.notes.subtitle'))}
          </Text>
        </View>
      </View>

      <View style={styles.toolbar}>
        {bookOptions.length > 0 && (
          <FilterChips<string>
            label={t('library.filter.book')}
            options={[
              { key: 'all', label: t('library.filter.all') },
              ...bookOptions.map((b) => ({ key: b.id, label: b.title })),
            ]}
            value={bookFilter}
            onChange={setBookFilter}
          />
        )}
        {!isBookmarksTab && (
          <FilterChips<'all' | 'note' | 'highlight'>
            label={t('library.filter.kind')}
            options={[
              { key: 'all', label: t('library.filter.all') },
              { key: 'note', label: t('library.rail.notes') },
              { key: 'highlight', label: t('library.filter.highlights') },
            ]}
            value={filterKind === 'bookmark' ? 'all' : filterKind}
            onChange={setFilterKind}
          />
        )}
        {!isBookmarksTab && (
          <FilterChips<NotesSort>
            label={t('library.notes.sort')}
            options={[
              { key: 'date-desc', label: t('library.notes.sortNewest') },
              { key: 'date-asc', label: t('library.notes.sortOldest') },
              { key: 'position', label: t('library.notes.sortPosition') },
            ]}
            value={sortOrder}
            onChange={setSortOrder}
          />
        )}
        {!isBookmarksTab && selectedBook && (
          <TouchableOpacity
            style={styles.addGeneral}
            onPress={() => setCreatingGeneralFor(selectedBook)}
            accessibilityRole="button"
          >
            <Text style={styles.addGeneralText}>+ {t('library.notes.general.add')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.content}>
        {loading ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyHint}>
              {isBookmarksTab ? t('library.bookmarks.loading') : t('library.notes.loading')}
            </Text>
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>{isBookmarksTab ? '🔖' : '📝'}</Text>
            <Text style={styles.emptyTitle}>
              {isBookmarksTab ? t('library.bookmarks.empty') : t('library.notes.emptyGlobal')}
            </Text>
            <Text style={styles.emptyHint}>
              {isBookmarksTab ? t('library.bookmarks.emptyHint') : t('library.notes.createHint')}
            </Text>
          </View>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.card} onPress={() => handleOpen(item)}>
                <View style={styles.cardTop}>
                  <Text style={[styles.kindBadge, item.general && styles.generalBadge]}>
                    {kindLabel(item)}
                  </Text>
                  <Text style={styles.bookTitle} numberOfLines={1}>
                    {item.bookTitle}
                  </Text>
                </View>
                <Text style={styles.preview} numberOfLines={3}>
                  {item.preview || t('library.kind.bookmark')}
                </Text>
                {item.body && item.body !== item.preview && (
                  <Text style={styles.noteBody} numberOfLines={3}>
                    {item.body}
                  </Text>
                )}
                <View style={styles.cardBottom}>
                  <Text style={styles.date}>
                    {formatDate(item.createdAt, locale)}
                    {item.general ? '' : ` · ${formatLocatorLabel(item.locator, locale)}`}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.deleteText}>{t('app.delete')}</Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            )}
          />
        )}
      </View>

      <LibraryTabs tab={tab} onTabChange={onTabChange} />
      <GeneralNoteModal
        visible={editingGeneral !== null}
        bookTitle={editingGeneral?.bookTitle ?? ''}
        initialBody={editingGeneral?.body ?? ''}
        onSave={handleSaveGeneral}
        onClose={() => setEditingGeneral(null)}
      />
      <GeneralNoteModal
        visible={creatingGeneralFor !== null}
        bookTitle={creatingGeneralFor?.title ?? ''}
        onSave={handleCreateGeneral}
        onClose={() => setCreatingGeneralFor(null)}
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
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 12,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: '#efe9dd',
  },
  sub: {
    fontSize: 13,
    color: '#8b8598',
    marginTop: 2,
  },
  toolbar: {
    gap: 10,
    paddingVertical: 12,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  addGeneral: {
    alignSelf: 'flex-start',
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#85b396',
  },
  addGeneralText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#85b396',
  },
  content: {
    flex: 1,
  },
  list: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: '#16141f',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#332f47',
    padding: 14,
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kindBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#c9a24b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  generalBadge: {
    color: '#85b396',
  },
  bookTitle: {
    flex: 1,
    fontSize: 13,
    color: '#cbc4ba',
  },
  preview: {
    fontSize: 14,
    lineHeight: 20,
    color: '#efe9dd',
  },
  noteBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#cbc4ba',
    fontStyle: 'italic',
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  date: {
    fontSize: 12,
    color: '#6a657a',
  },
  deleteText: {
    fontSize: 13,
    color: '#e8b4b4',
    fontWeight: '600',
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
});
