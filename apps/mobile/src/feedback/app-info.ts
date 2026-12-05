import { Platform } from 'react-native';
import type { AppInfo } from '@clio-reader/feedback';

import appJson from '../../app.json';

export function fetchAppInfo(): AppInfo {
  return {
    version: appJson.expo.version,
    platform: Platform.OS,
    osVersion: String(Platform.Version),
  };
}
