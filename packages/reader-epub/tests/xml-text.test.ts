import { describe, expect, it } from 'vitest';

import { decodeXmlEntities, extractXmlText } from '../src/xml-text.js';

describe('decodeXmlEntities', () => {
  it('decodes the predefined XML entities', () => {
    expect(
      decodeXmlEntities('Pride &amp; Prejudice &lt;1813&gt; &quot;x&quot; &apos;y&apos;'),
    ).toBe(`Pride & Prejudice <1813> "x" 'y'`);
  });

  it('decodes decimal and hexadecimal references', () => {
    expect(decodeXmlEntities('Caf&#233; &#x2014; &#X1F4D6;')).toBe('Café — 📖');
  });

  it('decodes each entity once', () => {
    expect(decodeXmlEntities('&amp;lt;')).toBe('&lt;');
  });

  it('keeps unknown or invalid references untouched', () => {
    expect(decodeXmlEntities('&copy; &#0; &#x110000; & alone')).toBe(
      '&copy; &#0; &#x110000; & alone',
    );
  });
});

describe('extractXmlText', () => {
  it('returns CDATA content verbatim', () => {
    expect(extractXmlText('<![CDATA[<b>Tom & Jerry</b>]]>')).toBe('<b>Tom & Jerry</b>');
  });

  it('mixes CDATA with escaped text and strips inner tags', () => {
    expect(extractXmlText('A &amp; <span>B</span> <![CDATA[& C]]>')).toBe('A & B & C');
  });

  it('collapses whitespace', () => {
    expect(extractXmlText('\n  Cien   años\n de soledad  ')).toBe('Cien años de soledad');
  });
});
