import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import booksIcon from '../../assets/empty-books.png';
import bookmarksIcon from '../../assets/empty-bookmarks.png';
import notesIcon from '../../assets/empty-notes.png';

export type EmptyStateIcon = 'books' | 'notes' | 'bookmarks';

const ICONS: Record<EmptyStateIcon, ImageSourcePropType> = {
  books: booksIcon,
  notes: notesIcon,
  bookmarks: bookmarksIcon,
};

interface EmptyStateProps {
  readonly icon: EmptyStateIcon;
  readonly title: string;
  readonly hint: string;
}

export function EmptyState({ icon, title, hint }: EmptyStateProps): JSX.Element {
  return (
    <View style={styles.container}>
      <View style={styles.medallion}>
        <Image source={ICONS[icon]} style={styles.icon} accessible={false} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 20,
  },
  medallion: {
    width: 76,
    height: 76,
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 38,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#16141f',
  },
  icon: {
    width: 32,
    height: 32,
    tintColor: '#c9a24b',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#cbc4ba',
    textAlign: 'center',
  },
  hint: {
    fontSize: 14,
    color: '#8b8598',
    textAlign: 'center',
  },
});
