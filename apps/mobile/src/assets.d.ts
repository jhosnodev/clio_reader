declare module '*.html' {
  const assetId: number;
  export default assetId;
}

declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';
  const source: ImageSourcePropType;
  export default source;
}
