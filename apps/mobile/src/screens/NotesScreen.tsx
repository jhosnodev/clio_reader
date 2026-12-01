import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Book } from '@clio-reader/domain';
import {
  listBookmarksManaged,
  listHighlightsManaged,
  listNotesManaged,
  removeBookmarkManaged,
  removeHighlightManaged,
  removeNoteManaged,
} from '@clio-reader/annotations';
import type { LibraryRepository } from '@clio-reader/library';

type LibraryTab = 'library' | 'notes' | 'bookmarks';

interface AnnotationItem {
  readonly id: string;
  readonly kind: 'note' | 'highlight' | 'bookmark';
  readonly bookId: string;
  readonly bookTitle: string;
  readonly body: string;
  readonly locatorJson: string;
  readonly createdAt: number;
  readonly preview: string;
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
          createdAt: n.createdAt,
          preview: n.selectedText ?? n.body,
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
          createdAt: h.createdAt,
          preview: h.selectedText ?? h.note ?? '',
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
          createdAt: b.createdAt,
          preview: b.label ?? 'Marcador',
        });
      }
    }),
  );

  return items.sort((a, b) => b.createdAt - a.createdAt);
}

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
  const [items, setItems] = useState<AnnotationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterKind, setFilterKind] = useState<'all' | 'note' | 'highlight' | 'bookmark'>('all');
  const [sortOrder, setSortOrder] = useState<'date-desc' | 'date-asc'>('date-desc');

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
    let list = items;
    if (isBookmarksTab) {
      list = list.filter((i) => i.kind === 'bookmark');
    } else if (filterKind === 'all') {
      list = list.filter((i) => i.kind !== 'bookmark');
    } else {
      list = list.filter((i) => i.kind === filterKind);
    }
    return [...list].sort((a, b) =>
      sortOrder === 'date-desc' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt,
    );
  }, [items, filterKind, sortOrder, isBookmarksTab]);

  const shown = visible;

  const handleDelete = useCallback(
    (item: AnnotationItem): void => {
      const label =
        item.kind === 'note'
          ? 'esta nota'
          : item.kind === 'highlight'
            ? 'este resaltado'
            : 'este marcador';
      Alert.alert('Eliminar', `¿Eliminar ${label}?`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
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
    [repository],
  );

  const handleOpen = useCallback(
    (item: AnnotationItem): void => {
      const book = books.find((b) => b.id === item.bookId);
      if (book) onOpenBook(book, item.locatorJson);
    },
    [books, onOpenBook],
  );

  const kindLabel = (kind: AnnotationItem['kind']): string =>
    kind === 'note' ? 'Nota' : kind === 'highlight' ? 'Resaltado' : 'Marcador';

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{isBookmarksTab ? 'Marcadores' : 'Notas y resaltados'}</Text>
          <Text style={styles.sub}>
            {isBookmarksTab ? 'Posiciones guardadas para volver' : 'Tus anotaciones por libro'}
          </Text>
        </View>
      </View>

      {!isBookmarksTab && (
        <View style={styles.toolbar}>
          {(['all', 'note', 'highlight'] as const).map((k) => (
            <TouchableOpacity
              key={k}
              style={[styles.chip, filterKind === k && styles.chipActive]}
              onPress={() => setFilterKind(k)}
            >
              <Text style={[styles.chipText, filterKind === k && styles.chipTextActive]}>
                {k === 'all' ? 'Todo' : k === 'note' ? 'Notas' : 'Resaltados'}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.chip}
            onPress={() => setSortOrder((s) => (s === 'date-desc' ? 'date-asc' : 'date-desc'))}
          >
            <Text style={styles.chipText}>{sortOrder === 'date-desc' ? '↓' : '↑'}</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.content}>
        {loading ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyHint}>Cargando…</Text>
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>{isBookmarksTab ? '🔖' : '📝'}</Text>
            <Text style={styles.emptyTitle}>
              {isBookmarksTab ? 'No hay marcadores' : 'No hay anotaciones'}
            </Text>
            <Text style={styles.emptyHint}>
              {isBookmarksTab
                ? 'Toca el botón de marcador mientras lees.'
                : 'Crea notas y resaltados desde el lector.'}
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
                  <Text style={styles.kindBadge}>{kindLabel(item.kind)}</Text>
                  <Text style={styles.bookTitle} numberOfLines={1}>
                    {item.bookTitle}
                  </Text>
                </View>
                <Text style={styles.preview} numberOfLines={3}>
                  {item.preview}
                </Text>
                {item.body && item.body !== item.preview && (
                  <Text style={styles.noteBody} numberOfLines={3}>
                    {item.body}
                  </Text>
                )}
                <View style={styles.cardBottom}>
                  <Text style={styles.date}>{new Date(item.createdAt).toLocaleDateString()}</Text>
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.deleteText}>Eliminar</Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            )}
          />
        )}
      </View>

      <View style={styles.tabs}>
        {[
          { id: 'library' as LibraryTab, label: 'Biblioteca' },
          { id: 'notes' as LibraryTab, label: 'Notas' },
          { id: 'bookmarks' as LibraryTab, label: 'Marcadores' },
        ].map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.tab, tab === t.id && styles.tabActive]}
            onPress={() => onTabChange(t.id)}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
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
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#221f33',
    borderWidth: 1,
    borderColor: '#332f47',
  },
  chipActive: {
    backgroundColor: '#c9a24b33',
    borderColor: '#c9a24b',
  },
  chipText: {
    fontSize: 13,
    color: '#8b8598',
  },
  chipTextActive: {
    color: '#c9a24b',
    fontWeight: '600',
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
  tabs: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#332f47',
    backgroundColor: '#16141f',
    paddingBottom: 24,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  tabActive: {
    borderTopWidth: 2,
    borderTopColor: '#c9a24b',
  },
  tabText: {
    fontSize: 13,
    color: '#6a657a',
  },
  tabTextActive: {
    color: '#c9a24b',
    fontWeight: '600',
  },
});
