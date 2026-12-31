import React from 'react';
import { Image } from 'react-native';
import type { IconName } from '@clio-reader/icons';
import { ICON_ASSETS } from './icon-assets';

interface IconProps {
  readonly name: IconName;
  readonly color: string;
  /** 16 junto a texto, 24 en botones y pestañas, 48 en pantallas vacías. */
  readonly size?: 16 | 24 | 48;
}

export function Icon({ name, color, size = 16 }: IconProps): JSX.Element {
  return (
    <Image
      source={ICON_ASSETS[name]}
      style={{ width: size, height: size, tintColor: color }}
      fadeDuration={0}
      accessible={false}
    />
  );
}
