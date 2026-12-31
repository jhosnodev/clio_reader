import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { IconName } from '@clio-reader/icons';
import { Icon } from './Icon';

export type EmptyStateIcon = 'books' | 'notes' | 'bookmarks';

const ICONS: Record<EmptyStateIcon, IconName> = {
  books: 'book-open',
  notes: 'notes',
  bookmarks: 'bookmark',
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
        <Icon name={ICONS[icon]} size={48} color="#c9a24b" />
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
    width: 88,
    height: 88,
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 44,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#16141f',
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
