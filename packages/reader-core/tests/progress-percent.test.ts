import { describe, expect, it } from 'vitest';
import type { ReaderLocator } from '@clio-reader/domain';

import { locatorToPercent, progressPercent, withProgression } from '../src/progress.js';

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
