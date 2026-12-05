import React, { useEffect, useState } from 'react';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  type FeedbackArea,
  type FeedbackCategory,
  type FeedbackDocumentFormat,
  type FeedbackReaction,
} from '@clio-reader/domain';
import { buildSubmissionFields, canSubmitFeedback } from '@clio-reader/feedback';
import type { MessageKey } from '@clio-reader/i18n';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { fetchAppInfo } from '../feedback/app-info';
import { getInstallationId } from '../feedback/installation-id';
import { getFeedbackService } from '../feedback/service';
import { useT } from '../i18n';

interface FeedbackPanelProps {
  readonly visible: boolean;
  readonly area: FeedbackArea;
  readonly initialCategory?: FeedbackCategory | undefined;
  readonly documentFormat?: FeedbackDocumentFormat | undefined;
  readonly onClose: () => void;
}

const REACTIONS: { id: FeedbackReaction; emoji: string; labelKey: MessageKey }[] = [
  { id: 'very_negative', emoji: '😞', labelKey: 'feedback.reaction.veryNegative' },
  { id: 'negative', emoji: '🙁', labelKey: 'feedback.reaction.negative' },
  { id: 'neutral', emoji: '😐', labelKey: 'feedback.reaction.neutral' },
  { id: 'positive', emoji: '🙂', labelKey: 'feedback.reaction.positive' },
  { id: 'very_positive', emoji: '😍', labelKey: 'feedback.reaction.veryPositive' },
];

const CATEGORY_LABEL_KEYS: Record<FeedbackCategory, MessageKey> = {
  bug: 'feedback.category.bug',
  idea: 'feedback.category.idea',
  praise: 'feedback.category.praise',
  general: 'feedback.category.general',
};

export function FeedbackPanel({
  visible,
  area,
  initialCategory,
  documentFormat,
  onClose,
}: FeedbackPanelProps): JSX.Element {
  const { t, locale, tp } = useT();
  const [reaction, setReaction] = useState<FeedbackReaction | null>(null);
  const [category, setCategory] = useState<FeedbackCategory | null>(initialCategory ?? null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if (visible && initialCategory) {
      setCategory(initialCategory);
    }
  }, [visible, initialCategory]);

  const canSubmit = canSubmitFeedback({ sending, reaction, message });

  const handleSend = async (): Promise<void> => {
    if (!canSubmit) return;
    setSending(true);
    setError(null);
    try {
      const appInfo = fetchAppInfo();
      const service = getFeedbackService();
      const fields = buildSubmissionFields({ reaction, category, message });
      await service.submitFeedback({
        appInfo,
        installationId: await getInstallationId(),
        ...fields,
        area,
        documentFormat,
        locale,
      });
      setPendingCount(await service.getPendingCount());
      setReaction(null);
      setCategory(initialCategory ?? null);
      setMessage('');
      setDone(true);
    } catch (err) {
      console.warn('[mobile] error guardando feedback:', err);
      setError(t('feedback.saveFailed'));
    } finally {
      setSending(false);
    }
  };

  const handleClose = (): void => {
    setError(null);
    setDone(false);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          <ScrollView contentContainerStyle={styles.dialogContent}>
            {done ? (
              <View style={styles.doneWrap}>
                <Text style={styles.doneIcon}>✓</Text>
                <Text style={styles.title}>{t('feedback.thanks')}</Text>
                <Text style={styles.desc}>{t('feedback.saved')}</Text>
                {pendingCount > 1 && (
                  <Text style={styles.pending}>{tp('feedback.pending', pendingCount)}</Text>
                )}
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={handleClose}
                  accessibilityRole="button"
                  accessibilityLabel={t('app.close')}
                >
                  <Text style={styles.primaryButtonText}>{t('app.close')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <Text style={styles.title}>{t('feedback.title')}</Text>
                <Text style={styles.privacy}>{t('feedback.privacy')}</Text>

                <Text style={styles.legend}>{t('feedback.experience')}</Text>
                <View style={styles.reactionsRow}>
                  {REACTIONS.map((r) => {
                    const selected = reaction === r.id;
                    return (
                      <TouchableOpacity
                        key={r.id}
                        style={[styles.reactionButton, selected && styles.reactionButtonSelected]}
                        onPress={() => setReaction(selected ? null : r.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={t(r.labelKey)}
                      >
                        <Text style={styles.reactionEmoji}>{r.emoji}</Text>
                        <Text style={styles.reactionLabel}>{t(r.labelKey)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.legend}>{t('feedback.categoryOptional')}</Text>
                <View style={styles.chipsRow}>
                  {FEEDBACK_CATEGORIES.map((c) => {
                    const selected = category === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setCategory(selected ? null : c)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {t(CATEGORY_LABEL_KEYS[c])}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.legend}>{t('feedback.messageLabel')}</Text>
                <TextInput
                  style={styles.textarea}
                  value={message}
                  onChangeText={setMessage}
                  maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
                  placeholder={t('feedback.messagePlaceholder')}
                  placeholderTextColor="#8b8598"
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel={t('feedback.messageLabel')}
                />
                <Text style={styles.counter} accessibilityLiveRegion="polite">
                  {message.length}/{FEEDBACK_MESSAGE_MAX_LENGTH}
                </Text>

                {error && (
                  <Text style={styles.error} accessibilityRole="alert">
                    {error}
                  </Text>
                )}

                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={handleClose}
                    disabled={sending}
                    accessibilityRole="button"
                    accessibilityLabel={t('app.cancel')}
                  >
                    <Text style={styles.secondaryButtonText}>{t('app.cancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
                    onPress={() => void handleSend()}
                    disabled={!canSubmit}
                    accessibilityRole="button"
                    accessibilityLabel={sending ? t('feedback.sending') : t('feedback.send')}
                  >
                    <Text style={styles.primaryButtonText}>
                      {sending ? t('feedback.sending') : t('feedback.send')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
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
    padding: 20,
  },
  dialog: {
    backgroundColor: '#16141f',
    borderWidth: 1,
    borderColor: '#c9a24b',
    borderRadius: 12,
    maxWidth: 480,
    width: '100%',
    maxHeight: '90%',
  },
  dialogContent: {
    padding: 20,
  },
  doneWrap: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  doneIcon: {
    fontSize: 36,
    color: '#c9a24b',
    fontWeight: '600',
  },
  title: {
    color: '#c9a24b',
    fontSize: 18,
    fontWeight: '600',
  },
  desc: {
    color: '#efe9dd',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  pending: {
    color: '#8b8598',
    fontSize: 13,
  },
  privacy: {
    color: '#8b8598',
    fontSize: 13,
    lineHeight: 19,
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    marginBottom: 14,
  },
  legend: {
    color: '#efe9dd',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  reactionButton: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    paddingHorizontal: 8,
    minWidth: 64,
    backgroundColor: '#221f33',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 10,
  },
  reactionButtonSelected: {
    borderColor: '#c9a24b',
    backgroundColor: '#100f18',
  },
  reactionEmoji: {
    fontSize: 20,
  },
  reactionLabel: {
    color: '#8b8598',
    fontSize: 10,
    textAlign: 'center',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#221f33',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 999,
  },
  chipSelected: {
    borderColor: '#c9a24b',
  },
  chipText: {
    color: '#efe9dd',
    fontSize: 13,
  },
  chipTextSelected: {
    color: '#c9a24b',
  },
  textarea: {
    minHeight: 96,
    padding: 10,
    backgroundColor: '#100f18',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 8,
    color: '#efe9dd',
    fontSize: 14,
    lineHeight: 20,
  },
  counter: {
    alignSelf: 'flex-end',
    color: '#8b8598',
    fontSize: 12,
    marginTop: 4,
  },
  error: {
    color: '#e08a8a',
    fontSize: 13,
    marginTop: 8,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  primaryButton: {
    backgroundColor: '#c9a24b',
    borderWidth: 1,
    borderColor: '#c9a24b',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#100f18',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#221f33',
    borderWidth: 1,
    borderColor: '#332f47',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#efe9dd',
    fontSize: 14,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
