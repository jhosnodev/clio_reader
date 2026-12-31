import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useT } from '../i18n';

interface GeneralNoteModalProps {
  readonly visible: boolean;
  readonly bookTitle: string;
  readonly initialBody?: string;
  readonly onSave: (body: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/** Crea o edita una nota general de un libro (sin página). */
export function GeneralNoteModal({
  visible,
  bookTitle,
  initialBody = '',
  onSave,
  onClose,
}: GeneralNoteModalProps): JSX.Element {
  const { t } = useT();
  const [body, setBody] = useState(initialBody);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setBody(initialBody);
  }, [visible, initialBody]);

  const editing = initialBody.length > 0;
  const canSave = body.trim().length > 0 && !saving;

  const handleSave = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    const ok = await onSave(body.trim());
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.title}>
            {editing ? t('library.notes.general.edit') : t('library.notes.general.add')}
          </Text>
          <Text style={styles.desc} numberOfLines={2}>
            {bookTitle}
          </Text>
          <TextInput
            style={styles.input}
            value={body}
            onChangeText={setBody}
            placeholder={t('library.notes.general.placeholder')}
            placeholderTextColor="#6a657a"
            multiline
            autoFocus
            accessibilityLabel={t('library.notes.general.placeholder')}
          />
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={onClose}
              disabled={saving}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryButtonText}>{t('library.notes.general.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryButton, !canSave && styles.disabled]}
              onPress={() => void handleSave()}
              disabled={!canSave}
              accessibilityRole="button"
            >
              <Text style={styles.primaryButtonText}>{t('library.notes.general.save')}</Text>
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
    marginBottom: 4,
  },
  desc: {
    color: '#8b8598',
    fontSize: 14,
    marginBottom: 14,
  },
  input: {
    minHeight: 110,
    maxHeight: 260,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#332f47',
    backgroundColor: '#100f18',
    color: '#efe9dd',
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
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
  disabled: {
    opacity: 0.5,
  },
});
