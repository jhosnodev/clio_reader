import { describe, expect, it } from 'vitest';
import {
  classifyReaderLink,
  decideWebviewNavigation,
  isAllowedExternalUrl,
  isHostRootNavigation,
} from '../src/links.js';

describe('classifyReaderLink', () => {
  it('classifies http, https and mailto as external', () => {
    expect(classifyReaderLink('https://www.gutenberg.org')).toEqual({
      kind: 'external',
      url: 'https://www.gutenberg.org',
    });
    expect(classifyReaderLink('http://example.com/a')).toEqual({
      kind: 'external',
      url: 'http://example.com/a',
    });
    expect(classifyReaderLink('mailto:autor@example.com')).toEqual({
      kind: 'external',
      url: 'mailto:autor@example.com',
    });
  });

  it('ignores dangerous or unsupported schemes', () => {
    expect(classifyReaderLink('javascript:alert(1)')).toEqual({ kind: 'ignore' });
    expect(classifyReaderLink('JavaScript:void(0)')).toEqual({ kind: 'ignore' });
    expect(classifyReaderLink('file:///etc/passwd')).toEqual({ kind: 'ignore' });
    expect(classifyReaderLink('data:text/html,hi')).toEqual({ kind: 'ignore' });
  });

  it('ignores empty hrefs', () => {
    expect(classifyReaderLink(null)).toEqual({ kind: 'ignore' });
    expect(classifyReaderLink('')).toEqual({ kind: 'ignore' });
    expect(classifyReaderLink('  #  ')).toEqual({ kind: 'ignore' });
  });

  it('classifies same-document fragments', () => {
    expect(classifyReaderLink('#note-1')).toEqual({ kind: 'fragment', fragment: 'note-1' });
    expect(classifyReaderLink('#secci%C3%B3n')).toEqual({ kind: 'fragment', fragment: 'sección' });
  });

  it('splits internal chapter links into path and fragment', () => {
    expect(classifyReaderLink('c2.xhtml#chap02')).toEqual({
      kind: 'internal',
      href: 'c2.xhtml',
      fragment: 'chap02',
    });
    expect(classifyReaderLink('../Text/c3.xhtml')).toEqual({
      kind: 'internal',
      href: '../Text/c3.xhtml',
    });
  });
});

describe('isAllowedExternalUrl', () => {
  it('accepts only http, https and mailto', () => {
    expect(isAllowedExternalUrl('https://a.dev')).toBe(true);
    expect(isAllowedExternalUrl('mailto:x@y.z')).toBe(true);
    expect(isAllowedExternalUrl('file:///tmp/x')).toBe(false);
    expect(isAllowedExternalUrl('not a url')).toBe(false);
  });
});

describe('decideWebviewNavigation', () => {
  const devReader = 'http://localhost:5173/reader.html';
  const prodReader = 'file:///opt/clio/resources/app/dist/reader.html';

  it('allows the reader page with any query or hash', () => {
    expect(decideWebviewNavigation(`${devReader}?uri=x&format=epub`, devReader)).toBe('allow');
    expect(decideWebviewNavigation(`${prodReader}?uri=x#top`, prodReader)).toBe('allow');
  });

  it('sends external web links to the system browser', () => {
    expect(decideWebviewNavigation('https://example.com', devReader)).toBe('external');
    expect(decideWebviewNavigation('https://evil.dev/reader.html', devReader)).toBe('external');
  });

  it('blocks chapter files resolved against the reader origin', () => {
    expect(decideWebviewNavigation('http://localhost:5173/c1.xhtml#chap01', devReader)).toBe(
      'block',
    );
    expect(
      decideWebviewNavigation('file:///opt/clio/resources/app/dist/c1.xhtml', prodReader),
    ).toBe('block');
    expect(decideWebviewNavigation('file:///etc/passwd', prodReader)).toBe('block');
  });
});

describe('isHostRootNavigation', () => {
  it('detects navigation back to the host page in dev and prod', () => {
    expect(isHostRootNavigation('http://localhost:5173/', 'http://localhost:5173/')).toBe(true);
    expect(
      isHostRootNavigation(
        'file:///opt/clio/dist/index.html',
        'file:///opt/clio/dist/index.html?x=1',
      ),
    ).toBe(true);
    expect(isHostRootNavigation('file:///opt/clio/dist/', 'file:///opt/clio/dist/index.html')).toBe(
      true,
    );
  });

  it('ignores external sites even at their root', () => {
    expect(isHostRootNavigation('https://example.com/', 'http://localhost:5173/')).toBe(false);
    expect(isHostRootNavigation('https://example.com', 'http://localhost:5173/')).toBe(false);
  });

  it('ignores other pages on the host origin and invalid input', () => {
    expect(
      isHostRootNavigation('http://localhost:5173/reader.html', 'http://localhost:5173/'),
    ).toBe(false);
    expect(isHostRootNavigation(undefined, 'http://localhost:5173/')).toBe(false);
    expect(isHostRootNavigation('::nope', 'http://localhost:5173/')).toBe(false);
  });
});
