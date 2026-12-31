import React, { useMemo } from 'react';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import type { Book } from '@clio-reader/domain';
import { countReadingBooks, recentlyAddedBooks, recentlyOpenedBooks } from '@clio-reader/library';
import { useT } from '../i18n';

const HOME_CARD_WIDTH = 168;

interface LibraryHomeProps {
  readonly books: readonly Book[];
  readonly renderCard: (book: Book, width: number) => JSX.Element;
  readonly onSearchPress: () => void;
}

/** Inicio de la biblioteca: búsqueda, "Continuar leyendo" y "Añadidos recientemente". */
export function LibraryHome({ books, renderCard, onSearchPress }: LibraryHomeProps): JSX.Element {
  const { t, tp } = useT();
  const recent = useMemo(() => recentlyOpenedBooks(books), [books]);
  const added = useMemo(() => recentlyAddedBooks(books), [books]);
  const readingCount = useMemo(() => countReadingBooks(books), [books]);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <TouchableOpacity
        style={styles.search}
        onPress={onSearchPress}
        accessibilityRole="search"
        accessibilityLabel={t('library.search.placeholder')}
      >
        <Text style={styles.searchIcon}>⌕</Text>
        <Text style={styles.searchPlaceholder}>{t('library.search.placeholder')}</Text>
      </TouchableOpacity>

      {recent.length > 0 && (
        <Section
          title={t('library.section.continue')}
          count={tp('library.section.inProgress', readingCount)}
        >
          {recent.map((book) => renderCard(book, HOME_CARD_WIDTH))}
        </Section>
      )}

      <Section title={t('library.section.recent')} count={t('library.section.lastSix')}>
        {added.map((book) => renderCard(book, HOME_CARD_WIDTH))}
      </Section>
    </ScrollView>
  );
}

function Section({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: string;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{count}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 16,
    gap: 24,
  },
  search: {
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#16141f',
  },
  searchIcon: {
    fontSize: 20,
    color: '#8b8598',
  },
  searchPlaceholder: {
    fontSize: 15,
    color: '#6a657a',
  },
  section: {
    gap: 12,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#efe9dd',
  },
  sectionCount: {
    fontSize: 12,
    color: '#6a657a',
  },
  row: {
    gap: 14,
    paddingHorizontal: 20,
  },
});
