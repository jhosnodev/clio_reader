import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { PALETTES } from '@clio-reader/themes';
import { useT } from '../i18n';

interface PalettePickerProps {
  readonly paletteId: string;
  readonly onSelect: (paletteId: string) => void;
}

export function PalettePicker({ paletteId, onSelect }: PalettePickerProps): JSX.Element {
  const { t } = useT();

  return (
    <View
      style={styles.grid}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('library.rail.themeSelect')}
    >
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
            onPress={() => onSelect(p.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={p.name}
          >
            <View style={[styles.swatchDot, { backgroundColor: p.dark.gold }]} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  swatch: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: '#332f47',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
});
