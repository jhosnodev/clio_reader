import { describe, expect, it } from 'vitest';
import type { ReaderLocator } from '@clio-reader/domain';

import {
  getResumePageScroll,
  locatorToPercent,
  progressPercent,
  withPageScroll,
  withProgression,
} from '../src/progress.js';

describe('withProgression', () => {
  it('stores the clamped book fraction on the locator', () => {
    const locator: ReaderLocator = { format: 'pdf', page: 2, progression: 1 };
    expect(withProgression(locator, 0.4)).toEqual({ format: 'pdf', page: 2, progression: 0.4 });
    expect(withProgression(locator, 7).progression).toBe(1);
    expect(withProgression(locator, Number.NaN)).toBe(locator);
  });

  it('makes the persisted percent match the reader footer', () => {
    const footer = progressPercent(2, 3, 1);
    const locator = withProgression({ format: 'cbz', page: 2 }, footer / 100);
    expect(footer).toBe(100);
    expect(Math.round(locatorToPercent(locator) * 100)).toBe(Math.round(footer));
  });
});

describe('page scroll for fixed-layout locators', () => {
  it('stores a rounded, non-negative scrollY on PDF and CBZ locators', () => {
    expect(withPageScroll({ format: 'pdf', page: 1 }, 120.6)).toEqual({
      format: 'pdf',
      page: 1,
      scrollY: 121,
    });
    expect(withPageScroll({ format: 'cbz', page: 1 }, -5)).toMatchObject({ scrollY: 0 });
  });

  it('leaves reflowable locators untouched', () => {
    const locator: ReaderLocator = { format: 'epub', href: 'c1.xhtml' };
    expect(withPageScroll(locator, 300)).toBe(locator);
    expect(getResumePageScroll(locator)).toBeUndefined();
  });

  it('reads the saved scrollY back', () => {
    expect(getResumePageScroll({ format: 'pdf', page: 2, scrollY: 171 })).toBe(171);
    expect(getResumePageScroll({ format: 'pdf', page: 2 })).toBeUndefined();
    expect(getResumePageScroll(undefined)).toBeUndefined();
  });
});
