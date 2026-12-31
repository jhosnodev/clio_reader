/**
 * themes.ts — acceso desktop a las paletas compartidas (@clio-reader/themes)
 *
 * Los datos de paletas viven en el paquete compartido (usable desde mobile).
 * Aquí quedan las helpers de DOM/localStorage propias del escritorio.
 */

import {
  ensureReadable,
  getPalette,
  pickReadable,
  resolvePaletteTokens,
  type ThemePalette,
} from '@clio-reader/themes';

export * from '@clio-reader/themes';
export type { ThemePalette };

/** Acento que se lee como texto sobre el fondo, y el color del texto que va encima de él. */
export function readableAccent(
  palette: ThemePalette,
  mode: 'dark' | 'light',
): { readonly color: string; readonly on: string } {
  const tokens = resolvePaletteTokens(palette, mode);
  const background = tokens['ink-950'] as string;
  const color = ensureReadable(tokens['gold'] as string, background);
  return { color, on: pickReadable([tokens['on-gold'] as string, background, '#ffffff'], color) };
}

/**
 * Aplica una paleta al DOM injectando CSS variables como inline style.
 * @param paletteId  ID de la paleta (ej: 'clio-3')
 * @param mode       'dark' | 'light'
 */
export function applyTheme(paletteId: string, mode: 'dark' | 'light'): void {
  // Apply to <html> so variables are available globally (including ReaderView)
  const html = document.documentElement;

  const palette = getPalette(paletteId);
  const src = resolvePaletteTokens(palette, mode);

  // Inject CSS variables as inline style
  const cssVars: string[] = [];
  for (const [key, val] of Object.entries(src)) {
    cssVars.push(`--${key}:${val}`);
  }

  // RGB decompositions (always from dark palette, needed for rgba() in both modes)
  if (mode === 'light') {
    cssVars.push(`--gold-rgb:${palette.dark['gold-rgb']}`);
    cssVars.push(`--verdigris-rgb:${palette.dark['verdigris-rgb']}`);
    cssVars.push(`--ink950-rgb:${palette.dark['ink950-rgb']}`);
    cssVars.push(`--rose-rgb:${palette.dark['rose-rgb']}`);
  }
  // Texto sobre el velo oscuro de las portadas (rgba(--ink950-rgb)): igual en ambos modos
  cssVars.push(`--scrim-tx:${palette.dark['tx-hi']}`);

  const accent = readableAccent(palette, mode);
  cssVars.push(`--cx-accent:${accent.color}`);
  cssVars.push(`--cx-on-accent:${accent.on}`);

  html.style.cssText = cssVars.join(';');

  // Set data attribute for CSS selectors
  html.setAttribute('data-app-theme', mode);
  html.setAttribute('data-palette', paletteId);
}

/**
 * Guarda la preferencia en localStorage
 */
export function savePalettePreference(paletteId: string, mode: 'dark' | 'light'): void {
  localStorage.setItem('clio-palette', JSON.stringify({ id: paletteId, mode }));
}

/**
 * Carga la preferencia desde localStorage.
 * Retorna null si no hay preferencia guardada.
 */
export function loadPalettePreference(): { id: string; mode: 'dark' | 'light' } | null {
  try {
    const raw = localStorage.getItem('clio-palette');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      (parsed.mode === 'dark' || parsed.mode === 'light')
    ) {
      return { id: parsed.id, mode: parsed.mode };
    }
  } catch {
    /* ignore */
  }
  return null;
}
