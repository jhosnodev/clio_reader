/** Contraste mínimo WCAG AA para texto normal. */
export const AA_CONTRAST = 4.5;

function toChannels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex(channels: readonly number[]): string {
  return `#${channels.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = toChannels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Oscurece o aclara el acento lo justo para que se lea como texto sobre el fondo. */
export function ensureReadable(color: string, background: string, minimum = AA_CONTRAST): string {
  const target = luminance(background) > 0.5 ? 0 : 255;
  const channels = toChannels(color);
  for (let step = 0; step <= 50; step++) {
    const candidate = toHex(channels.map((c) => c + (target - c) * (step / 50)));
    if (contrastRatio(candidate, background) >= minimum) return candidate;
  }
  return toHex([target, target, target]);
}

/** Primer color de la lista que se lee sobre el fondo; si ninguno llega, el mejor. */
export function pickReadable(
  candidates: readonly [string, ...string[]],
  background: string,
): string {
  const readable = candidates.find((c) => contrastRatio(c, background) >= AA_CONTRAST);
  if (readable) return readable;
  return candidates.reduce((best, c) =>
    contrastRatio(c, background) > contrastRatio(best, background) ? c : best,
  );
}
