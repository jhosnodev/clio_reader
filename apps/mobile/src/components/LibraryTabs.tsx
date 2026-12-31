import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { IconName } from '@clio-reader/icons';
import { useT } from '../i18n';
import { Icon } from './Icon';

export type LibraryTab = 'library' | 'notes' | 'bookmarks';

interface LibraryTabsProps {
  readonly tab: LibraryTab;
  readonly onTabChange: (tab: LibraryTab) => void;
}

export function LibraryTabs({ tab, onTabChange }: LibraryTabsProps): JSX.Element {
  const { t } = useT();
  const tabs: readonly {
    readonly id: LibraryTab;
    readonly icon: IconName;
    readonly label: string;
  }[] = [
    { id: 'library', icon: 'home', label: t('library.tab.library') },
    { id: 'notes', icon: 'notes', label: t('library.rail.notes') },
    { id: 'bookmarks', icon: 'bookmark', label: t('library.rail.bookmarks') },
  ];
  return (
    <View style={styles.tabs}>
      {tabs.map((item) => (
        <TouchableOpacity
          key={item.id}
          style={[styles.tab, tab === item.id && styles.tabActive]}
          onPress={() => onTabChange(item.id)}
        >
          <Icon name={item.icon} size={24} color={tab === item.id ? '#c9a24b' : '#8b8598'} />
          <Text style={[styles.tabText, tab === item.id && styles.tabTextActive]}>
            {item.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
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
    gap: 4,
    paddingVertical: 10,
  },
  tabActive: {
    borderTopWidth: 2,
    borderTopColor: '#c9a24b',
  },
  tabText: {
    fontSize: 13,
    color: '#8b8598',
  },
  tabTextActive: {
    color: '#c9a24b',
    fontWeight: '600',
  },
});
