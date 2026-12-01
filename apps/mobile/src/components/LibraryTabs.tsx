import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useT } from '../i18n';

export type LibraryTab = 'library' | 'notes' | 'bookmarks';

interface LibraryTabsProps {
  readonly tab: LibraryTab;
  readonly onTabChange: (tab: LibraryTab) => void;
}

export function LibraryTabs({ tab, onTabChange }: LibraryTabsProps): JSX.Element {
  const { t } = useT();
  const tabs: readonly { readonly id: LibraryTab; readonly label: string }[] = [
    { id: 'library', label: t('library.tab.library') },
    { id: 'notes', label: t('library.rail.notes') },
    { id: 'bookmarks', label: t('library.rail.bookmarks') },
  ];
  return (
    <View style={styles.tabs}>
      {tabs.map((item) => (
        <TouchableOpacity
          key={item.id}
          style={[styles.tab, tab === item.id && styles.tabActive]}
          onPress={() => onTabChange(item.id)}
        >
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
