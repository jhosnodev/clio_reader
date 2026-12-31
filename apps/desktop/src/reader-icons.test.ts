// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isIconName } from '@clio-reader/icons';
import { beforeEach, describe, expect, it } from 'vitest';

import { mountIcons, paintStars, starIcon } from './reader-icons';

const html = readFileSync(resolve(__dirname, '../reader.html'), 'utf8');

describe('reader icons', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('only asks for icons that exist', () => {
    const names = [...html.matchAll(/data-icon="([^"]*)"/g)].map((match) => match[1] ?? '');
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !isIconName(name))).toEqual([]);
  });

  it('draws declared icons and leaves unknown ones empty', () => {
    document.body.innerHTML = '<i data-icon="zen"></i><i data-icon="nope"></i>';
    mountIcons(document);
    const [known, unknown] = document.querySelectorAll('[data-icon]');
    expect(known?.querySelector('svg')).not.toBeNull();
    expect(unknown?.innerHTML).toBe('');
  });

  it('picks the star that matches the rating', () => {
    expect([1, 2, 3, 4].map((star) => starIcon(star, 2.5))).toEqual([
      'star',
      'star',
      'star-half',
      'star-empty',
    ]);
  });

  it('repaints stars and their checked state', () => {
    document.body.innerHTML = [1, 2, 3]
      .map((star) => `<span class="star-btn" data-star="${star}"></span>`)
      .join('');
    paintStars(document.body, 1.5);
    const stars = [...document.querySelectorAll<HTMLElement>('.star-btn')];
    expect(stars.map((star) => star.dataset.icon)).toEqual(['star', 'star-half', 'star-empty']);
    expect(stars.map((star) => star.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'false',
    ]);
  });
});
