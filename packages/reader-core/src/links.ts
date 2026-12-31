export const OPEN_URL_SENTINEL = '__clio_open_url__';

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i;

export type ReaderLink =
  | { readonly kind: 'external'; readonly url: string }
  | { readonly kind: 'fragment'; readonly fragment: string }
  | { readonly kind: 'internal'; readonly href: string; readonly fragment?: string }
  | { readonly kind: 'ignore' };

export type WebviewNavigationDecision = 'allow' | 'external' | 'block';

function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

function pageKey(url: URL): string {
  return `${url.protocol}//${url.host}${url.pathname}`;
}

function parseUrl(raw: string, base?: string): URL | null {
  try {
    return base === undefined ? new URL(raw) : new URL(raw, base);
  } catch {
    return null;
  }
}

export function isAllowedExternalUrl(raw: string): boolean {
  const url = parseUrl(raw);
  return url !== null && EXTERNAL_PROTOCOLS.has(url.protocol);
}

export function classifyReaderLink(rawHref: string | null | undefined): ReaderLink {
  const href = rawHref?.trim() ?? '';
  if (href === '' || href === '#') return { kind: 'ignore' };

  if (SCHEME_PATTERN.test(href)) {
    return isAllowedExternalUrl(href) ? { kind: 'external', url: href } : { kind: 'ignore' };
  }

  if (href.startsWith('#')) {
    return { kind: 'fragment', fragment: decodeFragment(href.slice(1)) };
  }

  const hashIndex = href.indexOf('#');
  const path = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const fragment = hashIndex >= 0 ? decodeFragment(href.slice(hashIndex + 1)) : '';
  if (path === '') {
    return fragment ? { kind: 'fragment', fragment } : { kind: 'ignore' };
  }
  return fragment ? { kind: 'internal', href: path, fragment } : { kind: 'internal', href: path };
}

export function decideWebviewNavigation(
  rawUrl: string,
  readerPageUrl: string,
): WebviewNavigationDecision {
  const target = parseUrl(rawUrl);
  const reader = parseUrl(readerPageUrl);
  if (!target || !reader) return 'block';
  if (pageKey(target) === pageKey(reader)) return 'allow';
  if (`${target.protocol}//${target.host}` === `${reader.protocol}//${reader.host}`) return 'block';
  return isAllowedExternalUrl(rawUrl) ? 'external' : 'block';
}

export function isHostRootNavigation(rawUrl: unknown, hostPageUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return false;
  const target = parseUrl(rawUrl);
  const host = parseUrl(hostPageUrl);
  if (!target || !host) return false;
  if (`${target.protocol}//${target.host}` !== `${host.protocol}//${host.host}`) return false;
  const hostDirectory = parseUrl('./', host.href);
  return (
    pageKey(target) === pageKey(host) ||
    (hostDirectory !== null && pageKey(target) === pageKey(hostDirectory))
  );
}
