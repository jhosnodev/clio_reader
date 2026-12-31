import { type Locale } from './locale.js';

const RELATIVE_UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
  ['day', 1],
];

export function formatDate(timestamp: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

type FallbackUnit = 'day' | 'week' | 'month' | 'year';

interface RelativeForms {
  readonly past: string;
  readonly pastOne: string;
  readonly future: string;
  readonly futureOne: string;
}

const RELATIVE_FORMS: Record<Locale, Record<FallbackUnit, RelativeForms>> = {
  en: {
    day: {
      past: '{n} days ago',
      pastOne: '1 day ago',
      future: 'in {n} days',
      futureOne: 'in 1 day',
    },
    week: {
      past: '{n} weeks ago',
      pastOne: '1 week ago',
      future: 'in {n} weeks',
      futureOne: 'in 1 week',
    },
    month: {
      past: '{n} months ago',
      pastOne: '1 month ago',
      future: 'in {n} months',
      futureOne: 'in 1 month',
    },
    year: {
      past: '{n} years ago',
      pastOne: '1 year ago',
      future: 'in {n} years',
      futureOne: 'in 1 year',
    },
  },
  es: {
    day: {
      past: 'hace {n} días',
      pastOne: 'hace 1 día',
      future: 'en {n} días',
      futureOne: 'en 1 día',
    },
    week: {
      past: 'hace {n} semanas',
      pastOne: 'hace 1 semana',
      future: 'en {n} semanas',
      futureOne: 'en 1 semana',
    },
    month: {
      past: 'hace {n} meses',
      pastOne: 'hace 1 mes',
      future: 'en {n} meses',
      futureOne: 'en 1 mes',
    },
    year: {
      past: 'hace {n} años',
      pastOne: 'hace 1 año',
      future: 'en {n} años',
      futureOne: 'en 1 año',
    },
  },
};

const FALLBACK_DIVISORS: Record<FallbackUnit, number> = { day: 1, week: 7, month: 30, year: 365 };

export function formatRelativeFallback(deltaDays: number, locale: Locale): string {
  if (Math.abs(deltaDays) < 1) return locale === 'en' ? 'today' : 'hoy';
  const sign = deltaDays < 0 ? -1 : 1;
  const abs = Math.abs(deltaDays);
  const unit: FallbackUnit = abs >= 365 ? 'year' : abs >= 30 ? 'month' : abs >= 7 ? 'week' : 'day';
  const n = Math.max(1, Math.round(abs / FALLBACK_DIVISORS[unit]));
  if (unit === 'day' && n === 1) {
    if (sign < 0) return locale === 'en' ? 'yesterday' : 'ayer';
    return locale === 'en' ? 'tomorrow' : 'mañana';
  }
  const forms = RELATIVE_FORMS[locale][unit];
  const template =
    sign < 0 ? (n === 1 ? forms.pastOne : forms.past) : n === 1 ? forms.futureOne : forms.future;
  return template.replace('{n}', String(n));
}

export function formatRelativeDate(timestamp: number, locale: Locale, now = Date.now()): string {
  const deltaDays = (timestamp - now) / 86_400_000;
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (Math.abs(deltaDays) < 1) return rtf.format(0, 'day');

    for (const [unit, days] of RELATIVE_UNITS) {
      if (Math.abs(deltaDays) >= days) {
        const value = Math.round(deltaDays / days);
        return rtf.format(value, unit);
      }
    }
    return rtf.format(Math.round(deltaDays), 'day');
  } catch {
    return formatRelativeFallback(deltaDays, locale);
  }
}
