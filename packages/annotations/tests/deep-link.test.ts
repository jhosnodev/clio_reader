import { describe, expect, it } from 'vitest';

import { findClioLink, obsidianLink, parseClioLink } from '../src/deep-link.js';

describe('parseClioLink', () => {
  it('lee libro y anotación', () => {
    expect(parseClioLink('clio://open?book=b%201&annotation=n-1')).toEqual({
      bookId: 'b 1',
      annotationId: 'n-1',
    });
    expect(parseClioLink('clio://open/?book=b1')).toEqual({ bookId: 'b1' });
  });

  it.each([
    'clio://open',
    'clio://open?annotation=n1',
    'clio://delete?book=b1',
    'https://open?book=b1',
    `clio://open?book=${'x'.repeat(300)}`,
    '--no-sandbox',
    '',
  ])('rechaza %j', (raw) => {
    expect(parseClioLink(raw)).toBeNull();
  });

  it('encuentra el enlace entre los argumentos', () => {
    expect(findClioLink(['/opt/clio', '--flag', 'clio://open?book=b1'])).toEqual({ bookId: 'b1' });
    expect(findClioLink(['/opt/clio', '.'])).toBeNull();
  });
});

describe('obsidianLink', () => {
  it('codifica los parámetros y omite los ausentes', () => {
    expect(obsidianLink({ bookId: 'b&1', annotationId: 'n1' }, 'Mi vault')).toBe(
      'obsidian://clio?vault=Mi%20vault&book=b%261&annotation=n1',
    );
    expect(obsidianLink({ bookId: 'b1' })).toBe('obsidian://clio?book=b1');
  });
});
