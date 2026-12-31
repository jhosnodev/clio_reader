import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Locale } from '@clio-reader/i18n';
import { FeedbackPanel } from '../components/FeedbackPanel';
import { PalettePicker } from '../components/PalettePicker';
import { useT } from '../i18n';

interface SettingsScreenProps {
  paletteId: string;
  onPaletteChange: (paletteId: string) => void;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  onBack: () => void;
}

export function SettingsScreen({
  paletteId,
  onPaletteChange,
  locale,
  onLocaleChange,
  onBack,
}: SettingsScreenProps): JSX.Element {
  const { t } = useT();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('settings.back')}
        >
          <Text style={styles.backGlyph}>←</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('settings.title')}</Text>
        <View style={styles.backPlaceholder} />
      </View>
      <View style={styles.content}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('library.rail.theme')}</Text>
          <PalettePicker paletteId={paletteId} onSelect={onPaletteChange} />
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('library.rail.language')}</Text>
          <View style={styles.languageRow}>
            <Text style={styles.languageHint}>
              {t(locale === 'es' ? 'settings.languageName.es' : 'settings.languageName.en')}
            </Text>
            <TouchableOpacity
              style={styles.localeButton}
              onPress={() => onLocaleChange(locale === 'es' ? 'en' : 'es')}
              accessibilityRole="button"
              accessibilityLabel={t('library.rail.languageSelect')}
            >
              <Text style={styles.localeButtonText}>{locale.toUpperCase()}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.feedbackRow}
            onPress={() => setFeedbackOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('feedback.title')}
          >
            <Text style={styles.sectionTitle}>{t('feedback.title')}</Text>
            <Text style={styles.feedbackChevron}>›</Text>
          </TouchableOpacity>
        </View>
      </View>
      <FeedbackPanel
        visible={feedbackOpen}
        area="settings"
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    backgroundColor: '#16141f',
    borderBottomWidth: 1,
    borderBottomColor: '#332f47',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#221f33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backGlyph: {
    color: '#efe9dd',
    fontSize: 20,
    fontWeight: '600',
    lineHeight: 24,
    width: '100%',
    textAlign: 'center',
    includeFontPadding: false,
  },
  backPlaceholder: {
    width: 40,
    height: 40,
  },
  title: {
    color: '#efe9dd',
    fontSize: 20,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 20,
    gap: 16,
  },
  section: {
    backgroundColor: '#16141f',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 14,
    padding: 18,
    gap: 14,
  },
  sectionTitle: {
    color: '#efe9dd',
    fontSize: 15,
    fontWeight: '600',
  },
  languageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  languageHint: {
    color: '#8b8598',
    fontSize: 13,
  },
  localeButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#221f33',
  },
  localeButtonText: {
    color: '#c9a24b',
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  feedbackChevron: {
    color: '#8b8598',
    fontSize: 22,
    fontWeight: '600',
  },
});
