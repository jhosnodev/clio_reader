import { describe, expect, it } from 'vitest';

import { formatDate, formatRelativeDate, formatRelativeFallback } from '../src/dates.js';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

describe('formatDate', () => {
  it('formats as short date with year', () => {
    expect(formatDate(new Date(2026, 5, 1).getTime(), 'es')).toBe('1 jun 2026');
    expect(formatDate(new Date(2026, 5, 1).getTime(), 'en')).toBe('Jun 1, 2026');
  });
});

describe('formatRelativeDate', () => {
  it('returns "today" for the same day', () => {
    expect(formatRelativeDate(NOW, 'es', NOW)).toBe('hoy');
    expect(formatRelativeDate(NOW, 'en', NOW)).toBe('today');
  });

  it('formats days, weeks and months', () => {
    expect(formatRelativeDate(NOW - 3 * 86_400_000, 'es', NOW)).toBe('hace 3 días');
    expect(formatRelativeDate(NOW - 3 * 86_400_000, 'en', NOW)).toBe('3 days ago');
    expect(formatRelativeDate(NOW - 14 * 86_400_000, 'en', NOW)).toBe('2 weeks ago');
    expect(formatRelativeDate(NOW + 60 * 86_400_000, 'es', NOW)).toBe('dentro de 2 meses');
  });

  it('falls back when Intl.RelativeTimeFormat is unavailable', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'RelativeTimeFormat');
    Object.defineProperty(Intl, 'RelativeTimeFormat', { value: undefined, configurable: true });
    try {
      expect(formatRelativeDate(NOW - 3 * 86_400_000, 'es', NOW)).toBe('hace 3 días');
      expect(formatRelativeDate(NOW - 3 * 86_400_000, 'en', NOW)).toBe('3 days ago');
      expect(formatRelativeDate(NOW, 'en', NOW)).toBe('today');
      expect(formatRelativeDate(NOW - 86_400_000, 'en', NOW)).toBe('yesterday');
    } finally {
      if (descriptor) Object.defineProperty(Intl, 'RelativeTimeFormat', descriptor);
    }
  });
});

describe('formatRelativeFallback', () => {
  it('mirrors relative units for both locales', () => {
    expect(formatRelativeFallback(0, 'en')).toBe('today');
    expect(formatRelativeFallback(-0.5, 'es')).toBe('hoy');
    expect(formatRelativeFallback(-1, 'en')).toBe('yesterday');
    expect(formatRelativeFallback(1, 'es')).toBe('mañana');
    expect(formatRelativeFallback(-3, 'en')).toBe('3 days ago');
    expect(formatRelativeFallback(-3, 'es')).toBe('hace 3 días');
    expect(formatRelativeFallback(-14, 'en')).toBe('2 weeks ago');
    expect(formatRelativeFallback(-60, 'es')).toBe('hace 2 meses');
    expect(formatRelativeFallback(-400, 'en')).toBe('1 year ago');
    expect(formatRelativeFallback(400, 'es')).toBe('en 1 año');
  });
});
