import { describe, expect, it } from 'vitest';

import { pixelCover } from './covers';

describe('pixelCover', () => {
  it('da siempre la misma portada al mismo libro', () => {
    expect(pixelCover('libro-1')).toBe(pixelCover('libro-1'));
  });

  it('usa las seis portadas', () => {
    const covers = Array.from({ length: 200 }, (_, i) => pixelCover(`libro-${i}`));
    expect(new Set(covers).size).toBe(6);
  });
});
