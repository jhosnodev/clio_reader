/** Capítulos mantenidos en el DOM a la vez en modo lectura continua. */
export const MAX_WINDOW_CHAPTERS = 4;

/** Margen de precarga, en múltiplos de la altura del viewport. */
export const PRELOAD_MARGIN_VH = 1.5;

export interface WindowRange {
  readonly first: number;
  readonly last: number;
}

/** Caja de una sección cargada, en coordenadas del contenido de `#page`. */
export interface SectionBox {
  readonly index: number;
  /** Inicio de la sección (incluye su margen superior). */
  readonly top: number;
  /** Fin exclusivo: el inicio de la sección siguiente o el fin del contenido. */
  readonly end: number;
}

export type PreloadAction = 'append' | 'prepend' | 'none';

/** scrollTop es entero y los bordes de sección fraccionarios: al saltar al
 *  inicio de un capítulo el borde puede quedar unas décimas por debajo. */
export const SECTION_EDGE_TOLERANCE_PX = 1;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Ventana inicial de hasta `max` capítulos alrededor de `order`: un capítulo
 * de contexto por encima y el resto hacia delante, recortada a los límites
 * del libro.
 */
export function initialWindow(
  order: number,
  count: number,
  max: number = MAX_WINDOW_CHAPTERS,
): WindowRange {
  if (count <= 0) return { first: 0, last: -1 };
  const focus = clamp(Math.trunc(order), 0, count - 1);
  const first = clamp(focus - 1, 0, Math.max(0, count - max));
  const last = Math.min(count - 1, first + max - 1);
  return { first, last };
}

/**
 * Índice del capítulo que ocupa la posición de lectura (borde superior del
 * viewport). Los huecos entre secciones (margen) pertenecen a la sección
 * anterior: la lectura continúa en el capítulo tras su final.
 */
export function sectionIndexAt(sections: readonly SectionBox[], readingY: number): number {
  if (sections.length === 0) return -1;
  for (const section of sections) {
    if (readingY < section.end - SECTION_EDGE_TOLERANCE_PX) return section.index;
  }
  return sections[sections.length - 1]!.index;
}

/**
 * Progreso 0..1 dentro de la sección, con la misma semántica que
 * `scrollRatio`: 0 al entrar, 1 al llegar al final; el contenido que cabe
 * en el viewport cuenta como leído (consistente con el modo capítulo único).
 */
export function sectionProgressRatio(
  section: SectionBox,
  readingY: number,
  viewportHeight: number,
): number {
  const scrollable = section.end - section.top - viewportHeight;
  if (scrollable <= 0) return readingY >= section.top ? 1 : 0;
  const ratio = (readingY - section.top) / scrollable;
  if (ratio <= 0) return 0;
  if (ratio >= 1) return 1;
  return ratio;
}

/**
 * Precarga al acercarse al borde de la ventana cargada. `marginPx` por
 * defecto es 1.5 × altura del viewport.
 */
export function preloadAction(input: {
  readonly readingY: number;
  readonly viewportHeight: number;
  readonly sections: readonly SectionBox[];
  readonly window: WindowRange;
  readonly count: number;
  readonly marginPx?: number;
}): PreloadAction {
  const first = input.sections[0];
  const last = input.sections[input.sections.length - 1];
  if (!first || !last) return 'none';
  const margin = input.marginPx ?? Math.round(input.viewportHeight * PRELOAD_MARGIN_VH);

  if (
    input.window.last < input.count - 1 &&
    input.readingY + input.viewportHeight + margin >= last.end
  ) {
    return 'append';
  }
  if (input.window.first > 0 && input.readingY - margin <= first.top) {
    return 'prepend';
  }
  return 'none';
}

function sectionOutside(
  sections: readonly SectionBox[],
  index: number,
  viewportTop: number,
  viewportBottom: number,
): boolean {
  const box = sections.find((section) => section.index === index);
  if (!box) return true;
  return box.end <= viewportTop || box.top >= viewportBottom;
}

/**
 * Capítulos a descargar para respetar el máximo, sin tocar los que se ven:
 * solo caen las secciones fuera del viewport y nunca la actual. Con
 * capítulos más pequeños que el viewport la ventana puede exceder el
 * máximo hasta que algo salga de pantalla; el tope duro evita el crecimiento
 * sin límite.
 */
export function trimPlan(input: {
  readonly window: WindowRange;
  readonly current: number;
  readonly sections: readonly SectionBox[];
  readonly viewportTop: number;
  readonly viewportBottom: number;
  readonly max?: number;
}): readonly number[] {
  const max = input.max ?? MAX_WINDOW_CHAPTERS;
  const hardCap = max + 2;
  const drops: number[] = [];
  let first = input.window.first;
  let last = input.window.last;
  const size = (): number => last - first + 1;

  while (size() > max) {
    const forced = size() > hardCap;
    const canDropFirst =
      first < input.current &&
      (forced || sectionOutside(input.sections, first, input.viewportTop, input.viewportBottom));
    const canDropLast =
      last > input.current &&
      (forced || sectionOutside(input.sections, last, input.viewportTop, input.viewportBottom));

    if (canDropFirst && canDropLast) {
      if (input.current - first >= last - input.current) {
        drops.push(first);
        first += 1;
      } else {
        drops.push(last);
        last -= 1;
      }
    } else if (canDropFirst) {
      drops.push(first);
      first += 1;
    } else if (canDropLast) {
      drops.push(last);
      last -= 1;
    } else {
      break;
    }
  }
  return drops;
}

function sectionBounds(
  section: SectionBox,
  viewportHeight: number,
): { start: number; end: number } {
  const start = section.index === 0 ? 0 : section.top;
  return { start, end: Math.max(start, section.end - viewportHeight) };
}

/**
 * scrollTop para Inicio/Fin dentro de la lectura continua: el borde del
 * capítulo visible o, si ya se está en él, el del anterior/siguiente cargado
 * (como al pulsar la tecla otra vez). `null` si no hay secciones.
 */
export function chapterBoundaryScrollTop(
  sections: readonly SectionBox[],
  scrollTop: number,
  viewportHeight: number,
  edge: 'start' | 'end',
): number | null {
  const at = sections.findIndex((s) => s.index === sectionIndexAt(sections, scrollTop));
  if (at < 0) return null;
  const bounds = (i: number) => sectionBounds(sections[i]!, viewportHeight);
  if (edge === 'start') {
    const { start } = bounds(at);
    return start < scrollTop - 1 || at === 0 ? start : bounds(at - 1).start;
  }
  const { end } = bounds(at);
  return end > scrollTop + 1 || at === sections.length - 1 ? end : bounds(at + 1).end;
}
