export const MIN_SEARCH_QUERY_LENGTH = 2;
export const SEARCH_CONTEXT_LENGTH = 40;

export interface TextMatch {
  readonly start: number;
  readonly end: number;
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

export interface FindTextMatchesOptions {
  readonly maxMatches?: number;
  readonly contextLength?: number;
}

interface FoldedText {
  readonly folded: string;
  readonly sourceIndex: readonly number[];
}

function foldChar(char: string): string {
  return char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function foldText(text: string): FoldedText {
  let folded = '';
  const sourceIndex: number[] = [];
  let offset = 0;
  for (const char of text) {
    const piece = foldChar(char);
    for (let i = 0; i < piece.length; i++) sourceIndex.push(offset);
    folded += piece;
    offset += char.length;
  }
  sourceIndex.push(offset);
  return { folded, sourceIndex };
}

export function normalizeSearchQuery(query: string): string {
  return foldText(query.replace(/\s+/g, ' ').trim()).folded;
}

export function isSearchableQuery(query: string): boolean {
  return normalizeSearchQuery(query).length >= MIN_SEARCH_QUERY_LENGTH;
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ');
}

export function findTextMatches(
  text: string,
  query: string,
  options: FindTextMatchesOptions = {},
): TextMatch[] {
  const needle = normalizeSearchQuery(query);
  if (needle.length < MIN_SEARCH_QUERY_LENGTH) return [];
  const maxMatches = options.maxMatches ?? Number.POSITIVE_INFINITY;
  const contextLength = options.contextLength ?? SEARCH_CONTEXT_LENGTH;
  const { folded, sourceIndex } = foldText(text);

  const matches: TextMatch[] = [];
  let from = 0;
  while (matches.length < maxMatches) {
    const at = folded.indexOf(needle, from);
    if (at < 0) break;
    const start = sourceIndex[at]!;
    const end = sourceIndex[at + needle.length]!;
    const beforeFrom = Math.max(0, start - contextLength);
    const afterTo = Math.min(text.length, end + contextLength);
    let before = collapseWhitespace(text.slice(beforeFrom, start));
    let after = collapseWhitespace(text.slice(end, afterTo));
    if (beforeFrom > 0 && /\s/.test(before)) before = before.replace(/^\S*\s/, '');
    if (afterTo < text.length && /\s/.test(after)) after = after.replace(/\s\S*$/, '');
    matches.push({
      start,
      end,
      before: before.trimStart(),
      match: text.slice(start, end),
      after: after.trimEnd(),
    });
    from = at + needle.length;
  }
  return matches;
}
