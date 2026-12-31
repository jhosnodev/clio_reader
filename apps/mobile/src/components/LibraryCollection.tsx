import React, { useMemo } from 'react';
import { FlatList, View, Text, TextInput, StyleSheet } from 'react-native';
import type { Book } from '@clio-reader/domain';
import {
  collectionLanguages,
  countReadingBooks,
  filterBookCollection,
  type CollectionFormatFilter,
  type CollectionSort,
  type CollectionStatusFilter,
} from '@clio-reader/library';
import { FilterChips } from './FilterChips';
import { useT } from '../i18n';

export interface CollectionFilters {
  readonly status: CollectionStatusFilter;
  readonly format: CollectionFormatFilter;
  readonly language: string;
  readonly sort: CollectionSort;
  readonly query: string;
}

export const DEFAULT_COLLECTION_FILTERS: CollectionFilters = {
  status: 'all',
  format: 'all',
  language: 'all',
  sort: 'title',
  query: '',
};

interface LibraryCollectionProps {
  readonly books: readonly Book[];
  readonly filters: CollectionFilters;
  readonly onFiltersChange: (filters: CollectionFilters) => void;
  readonly autoFocusSearch: boolean;
  readonly renderCard: (book: Book) => JSX.Element;
}

/** Colección: búsqueda por título o autor, filtros de estado/formato/idioma y orden. */
export function LibraryCollection({
  books,
  filters,
  onFiltersChange,
  autoFocusSearch,
  renderCard,
}: LibraryCollectionProps): JSX.Element {
  const { t } = useT();
  const list = useMemo(() => filterBookCollection(books, filters), [books, filters]);
  const languages = useMemo(() => collectionLanguages(books), [books]);
  const set = (patch: Partial<CollectionFilters>): void =>
    onFiltersChange({ ...filters, ...patch });

  const header = (
    <View style={styles.filters}>
      <Text style={styles.subtitle}>
        {t('library.collection.subtitle', {
          total: books.length,
          reading: countReadingBooks(books),
        })}
      </Text>
      <TextInput
        style={styles.search}
        value={filters.query}
        onChangeText={(query) => set({ query })}
        placeholder={t('library.collection.search')}
        placeholderTextColor="#6a657a"
        autoFocus={autoFocusSearch}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={t('library.collection.search')}
      />
      <FilterChips<CollectionStatusFilter>
        options={[
          { key: 'all', label: t('library.filter.all') },
          { key: 'reading', label: t('library.status.reading') },
          { key: 'unread', label: t('library.status.unread') },
          { key: 'opened', label: t('library.filter.read') },
        ]}
        value={filters.status}
        onChange={(status) => set({ status })}
      />
      <FilterChips<CollectionFormatFilter>
        label={t('library.filter.format')}
        options={[
          { key: 'all', label: t('library.filter.all') },
          { key: 'epub', label: 'EPUB' },
          { key: 'pdf', label: 'PDF' },
          { key: 'cbz', label: 'CBZ' },
          { key: 'md', label: 'MD' },
        ]}
        value={filters.format}
        onChange={(format) => set({ format })}
      />
      {languages.length > 0 && (
        <FilterChips<string>
          label={t('library.filter.language')}
          options={[
            { key: 'all', label: t('library.filter.all') },
            ...languages.map((language) => ({ key: language, label: language })),
          ]}
          value={filters.language}
          onChange={(language) => set({ language })}
        />
      )}
      <FilterChips<CollectionSort>
        label={t('library.filter.sortBy')}
        options={[
          { key: 'title', label: t('library.sort.title') },
          { key: 'author', label: t('library.sort.author') },
          { key: 'language', label: t('library.sort.language') },
          { key: 'status', label: t('library.sort.status') },
        ]}
        value={filters.sort}
        onChange={(sort) => set({ sort })}
      />
    </View>
  );

  return (
    <FlatList
      data={list}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t('library.empty.results')}</Text>
          <Text style={styles.emptyHint}>{t('library.empty.resultsHint')}</Text>
        </View>
      }
      renderItem={({ item }) => renderCard(item)}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 20,
  },
  filters: {
    gap: 12,
    paddingTop: 16,
    paddingBottom: 18,
  },
  subtitle: {
    fontSize: 13,
    color: '#8b8598',
    paddingHorizontal: 20,
  },
  search: {
    marginHorizontal: 20,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#16141f',
    color: '#efe9dd',
    fontSize: 15,
  },
  row: {
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  empty: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 40,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#cbc4ba',
  },
  emptyHint: {
    fontSize: 14,
    color: '#6a657a',
    textAlign: 'center',
  },
});
