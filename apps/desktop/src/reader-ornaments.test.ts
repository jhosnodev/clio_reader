// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';

import { decorateOpening } from './reader-ornaments';

const LONG = 'Fue en una noche lúgubre de noviembre cuando vi el resultado de mis fatigas. '.repeat(
  4,
);

function decorate(html: string): { heading: Element | null; dropcap: Element | null } {
  document.body.innerHTML = html;
  const before = document.body.textContent;
  decorateOpening(document.body);
  expect(document.body.textContent).toBe(before);
  return {
    heading: document.querySelector('.r-opening'),
    dropcap: document.querySelector('.r-dropcap'),
  };
}

describe('decorateOpening', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('marks the first heading and the paragraph that follows it', () => {
    const { heading, dropcap } = decorate(`<h2>Capítulo 5</h2><p>${LONG}</p><p>${LONG}</p>`);
    expect(heading?.textContent).toBe('Capítulo 5');
    expect(dropcap).toBe(document.querySelector('p'));
  });

  it('ignores text that comes before the heading', () => {
    const { dropcap } = decorate(`<p>${LONG}</p><h2>Capítulo 5</h2><p>${LONG}</p>`);
    expect(dropcap).toBe(document.querySelectorAll('p')[1]);
  });

  it.each([
    ['a short first paragraph', `<h1>Título</h1><p>Mary Shelley</p><p>${LONG}</p>`],
    ['dialogue', `<h1>Título</h1><p>—${LONG}</p>`],
    ['other scripts', `<h1>Título</h1><p>${'Мой дядя самых честных правил. '.repeat(8)}</p>`],
    ['quotes', `<h1>Título</h1><blockquote><p>${LONG}</p></blockquote>`],
  ])('leaves %s without a drop cap', (_, html) => {
    const { heading, dropcap } = decorate(html);
    expect(heading).not.toBeNull();
    expect(dropcap).toBeNull();
  });

  it('leaves chapters without a title, or with a very long one, untouched', () => {
    expect(decorate(`<p>${LONG}</p>`).dropcap).toBeNull();
    expect(decorate(`<h1>${LONG}</h1><p>${LONG}</p>`).heading).toBeNull();
  });
});
