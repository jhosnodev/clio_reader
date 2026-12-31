const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const ENTITY_PATTERN = /&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi;
const CDATA_PATTERN = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
const MAX_CODE_POINT = 0x10ffff;

function decodeEntity(match: string, body: string): string {
  if (body[0] === '#') {
    const isHex = body[1] === 'x' || body[1] === 'X';
    const codePoint = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > MAX_CODE_POINT) return match;
    return String.fromCodePoint(codePoint);
  }
  return NAMED_ENTITIES[body.toLowerCase()] ?? match;
}

export function decodeXmlEntities(value: string): string {
  return value.replace(ENTITY_PATTERN, decodeEntity);
}

export function extractXmlText(raw: string): string {
  let text = '';
  let last = 0;
  for (const match of raw.matchAll(CDATA_PATTERN)) {
    const index = match.index ?? 0;
    text += decodeXmlEntities(raw.slice(last, index).replace(/<[^>]*>/g, ''));
    text += match[1] ?? '';
    last = index + match[0].length;
  }
  text += decodeXmlEntities(raw.slice(last).replace(/<[^>]*>/g, ''));
  return text.replace(/\s+/g, ' ').trim();
}
