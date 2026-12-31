import React from 'react';
import { Modal, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import type { Book } from '@clio-reader/domain';
import type { IconName } from '@clio-reader/icons';
import { useT } from '../i18n';
import { Icon } from './Icon';

interface BookActionsModalProps {
  readonly book: Book | null;
  readonly onAddGeneralNote: (book: Book) => void;
  readonly onTransferAnnotations: (book: Book) => void;
  readonly onDelete: (book: Book) => void;
  readonly onClose: () => void;
}

/** Menú de la tarjeta: Alert de Android solo admite tres botones. */
export function BookActionsModal({
  book,
  onAddGeneralNote,
  onTransferAnnotations,
  onDelete,
  onClose,
}: BookActionsModalProps): JSX.Element {
  const { t } = useT();

  const run = (action: (target: Book) => void): void => {
    if (!book) return;
    onClose();
    action(book);
  };

  const items: readonly {
    label: string;
    icon: IconName;
    action: (target: Book) => void;
    danger?: boolean;
  }[] = [
    { label: t('library.notes.general.add'), icon: 'quill', action: onAddGeneralNote },
    { label: t('export.title'), icon: 'export', action: onTransferAnnotations },
    { label: t('app.delete'), icon: 'trash', action: onDelete, danger: true },
  ];

  return (
    <Modal visible={book !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button">
        <Pressable style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.title} numberOfLines={2}>
            {book?.title}
          </Text>
          {items.map((item) => (
            <TouchableOpacity
              key={item.label}
              style={styles.item}
              onPress={() => run(item.action)}
              accessibilityRole="button"
            >
              <Icon name={item.icon} size={24} color={item.danger ? '#e0786a' : '#c9a24b'} />
              <Text style={[styles.itemText, item.danger && styles.danger]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.cancel} onPress={onClose} accessibilityRole="button">
            <Text style={styles.cancelText}>{t('app.cancel')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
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
    paddingVertical: 12,
  },
  title: {
    color: '#efe9dd',
    fontSize: 18,
    fontWeight: '600',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 10,
  },
  item: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: '#2a2638',
  },
  itemText: {
    color: '#efe9dd',
    fontSize: 16,
  },
  danger: {
    color: '#e0786a',
  },
  cancel: {
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: '#2a2638',
  },
  cancelText: {
    color: '#8b8598',
    fontSize: 15,
    fontWeight: '600',
  },
});
