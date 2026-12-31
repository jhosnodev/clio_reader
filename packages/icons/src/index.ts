import { GLYPHS, ICON_GRID_SIZE } from './glyphs.js';

export { ICON_GRID_SIZE };

export type IconName = keyof typeof GLYPHS;

export const ICON_NAMES = Object.keys(GLYPHS) as readonly IconName[];

export function isIconName(value: string): value is IconName {
  return Object.hasOwn(GLYPHS, value);
}

export function iconRows(name: IconName): readonly string[] {
  return GLYPHS[name].trim().split('\n');
}

function rowsToPath(rows: readonly string[]): string {
  return rows
    .flatMap((row, y) =>
      [...row.matchAll(/#+/g)].map(
        (run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`,
      ),
    )
    .join('');
}

const paths = new Map<IconName, string>();

/** Trazado SVG del icono, para un `viewBox` de 16 × 16. */
export function iconPath(name: IconName): string {
  const cached = paths.get(name);
  if (cached !== undefined) return cached;
  const path = rowsToPath(iconRows(name));
  paths.set(name, path);
  return path;
}

/** Icono como texto SVG. Usa 16, 32 o 48 px para que los píxeles queden enteros. */
export function iconSvg(name: IconName, size: number = ICON_GRID_SIZE): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${ICON_GRID_SIZE} ${ICON_GRID_SIZE}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${iconPath(name)}"/></svg>`;
}
