import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { PALETTES, getPalette } from '@clio-reader/themes';
import { useT } from '../i18n';

interface PalettePickerProps {
  readonly paletteId: string;
  readonly onSelect: (paletteId: string) => void;
}

export function PalettePicker({ paletteId, onSelect }: PalettePickerProps): JSX.Element {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  const active = getPalette(paletteId);
  const cardWidth = Math.min(width - 48, 360);

  return (
    <>
      <TouchableOpacity
        style={[
          styles.trigger,
          { backgroundColor: active.dark['ink-950'], borderColor: active.dark.gold },
        ]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('library.rail.themeSelect')}
      >
        <View style={[styles.triggerDot, { backgroundColor: active.dark.gold }]} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={[styles.card, { width: cardWidth }]} onPress={() => undefined}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{t('library.rail.theme')}</Text>
              <TouchableOpacity
                onPress={() => setOpen(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={t('app.close')}
              >
                <Text style={styles.close}>×</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.grid}>
              {PALETTES.map((p) => {
                const selected = p.id === paletteId;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[
                      styles.swatch,
                      { backgroundColor: p.dark['ink-950'] },
                      selected && { borderColor: p.dark.gold },
                    ]}
                    onPress={() => {
                      onSelect(p.id);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={p.name}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: p.dark.gold }]} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(16,15,24,.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#16141f',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#332f47',
    padding: 18,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#efe9dd',
  },
  close: {
    fontSize: 24,
    lineHeight: 26,
    color: '#8b8598',
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  swatch: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
});
