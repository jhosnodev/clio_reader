import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import type { Book } from '@clio-reader/domain';
import { useT } from '../i18n';

interface ExportAnnotationsModalProps {
  book: Book | null;
  busy: 'export' | 'import' | null;
  onExport: () => void;
  onImport: () => void;
  onClose: () => void;
}

export function ExportAnnotationsModal({
  book,
  busy,
  onExport,
  onImport,
  onClose,
}: ExportAnnotationsModalProps): JSX.Element {
  const { t } = useT();
  const disabled = busy !== null;

  return (
    <Modal visible={book !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.title}>{t('export.title')}</Text>
          <Text style={styles.desc}>
            {t('export.descPrefix')} <Text style={styles.bookTitle}>{book?.title}</Text>{' '}
            {t('export.descSuffix')}
          </Text>
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={onClose}
              disabled={disabled}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryButtonText}>{t('app.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={onImport}
              disabled={disabled}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryButtonText}>
                {busy === 'import' ? t('export.importing') : t('export.importMd')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={onExport}
              disabled={disabled}
              accessibilityRole="button"
            >
              <Text style={styles.primaryButtonText}>
                {busy === 'export' ? t('export.exporting') : t('export.exportMd')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#16141f',
    borderWidth: 1,
    borderColor: '#5a4f2e',
    borderRadius: 14,
    padding: 20,
  },
  title: {
    color: '#efe9dd',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  desc: {
    color: '#8b8598',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  bookTitle: {
    color: '#efe9dd',
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 10,
  },
  secondaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#221f33',
  },
  secondaryButtonText: {
    color: '#efe9dd',
    fontSize: 14,
    fontWeight: '600',
  },
  primaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#c9a24b',
  },
  primaryButtonText: {
    color: '#100f18',
    fontSize: 14,
    fontWeight: '600',
  },
});
