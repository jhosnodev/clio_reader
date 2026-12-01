import { useMemo, useSyncExternalStore } from 'react';
import {
  coerceLocale,
  detectLocale,
  getLocale,
  setLocale,
  subscribeLocale,
  t,
  tp,
  type Locale,
  type MessageKey,
  type MessageParams,
} from '@clio-reader/i18n';

export function detectDeviceLocale(): Locale {
  try {
    return coerceLocale(Intl.DateTimeFormat().resolvedOptions().locale) ?? detectLocale();
  } catch {
    return detectLocale();
  }
}

export function bootstrapLocale(): void {
  setLocale(detectDeviceLocale());
}

export interface Translator {
  readonly locale: Locale;
  readonly t: (key: MessageKey, params?: MessageParams) => string;
  readonly tp: (baseKey: string, count: number, params?: Omit<MessageParams, 'count'>) => string;
}

export function useT(): Translator {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale);
  return useMemo(
    () => ({
      locale,
      t: (key: MessageKey, params?: MessageParams) => t(key, params),
      tp: (baseKey: string, count: number, params?: Omit<MessageParams, 'count'>) =>
        tp(baseKey, count, params),
    }),
    [locale],
  );
}
