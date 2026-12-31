export type ScrollCommand =
  | { readonly kind: 'step'; readonly direction: 'forward' | 'backward' }
  | { readonly kind: 'turn'; readonly direction: 'forward' | 'backward' }
  | {
      readonly kind: 'boundary';
      readonly edge: 'start' | 'end';
      readonly scope: 'chapter' | 'book';
    };

export interface KeyModifiers {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/**
 * Traduce una tecla a un comando de lectura. ↑/↓, AvPág/RePág y Espacio
 * avanzan dentro del contenido; ←/→ pasan de capítulo o página; Inicio/Fin
 * van al borde del capítulo (con Ctrl/Cmd, al del libro). `onControl` indica
 * que el foco está en un botón o enlace: ahí Espacio conserva su función.
 */
export function scrollCommandForKey(
  key: string,
  modifiers: KeyModifiers,
  onControl = false,
): ScrollCommand | null {
  if (modifiers.altKey) return null;
  const primary = modifiers.ctrlKey || modifiers.metaKey;

  if (key === 'Home' || key === 'End') {
    return {
      kind: 'boundary',
      edge: key === 'Home' ? 'start' : 'end',
      scope: primary ? 'book' : 'chapter',
    };
  }
  if (primary) return null;

  switch (key) {
    case 'ArrowDown':
    case 'PageDown':
      return { kind: 'step', direction: 'forward' };
    case 'ArrowUp':
    case 'PageUp':
      return { kind: 'step', direction: 'backward' };
    case ' ':
      if (onControl) return null;
      return { kind: 'step', direction: modifiers.shiftKey ? 'backward' : 'forward' };
    case 'ArrowRight':
      return { kind: 'turn', direction: 'forward' };
    case 'ArrowLeft':
      return { kind: 'turn', direction: 'backward' };
    default:
      return null;
  }
}

/** Píxeles de rueda acumulados en el borde necesarios para pasar de página. */
export const WHEEL_TURN_THRESHOLD_PX = 60;
/** Pausa mínima entre eventos de rueda para considerar un gesto nuevo. */
export const WHEEL_GESTURE_GAP_MS = 250;

export interface ScrollEdges {
  readonly atStart: boolean;
  readonly atEnd: boolean;
}

export type WheelPagerResult = 'forward' | 'backward' | 'swallow' | null;

export interface WheelPager {
  onWheel(deltaY: number, edges: ScrollEdges, now: number): WheelPagerResult;
  reset(): void;
}

/**
 * Paso de página con la rueda para formatos de página fija. Solo un gesto
 * que empieza con la página ya en el borde la pasa: la inercia del gesto que
 * llevó hasta el borde nunca salta a la página siguiente. El resto del gesto
 * que pasó la página se descarta (`swallow`) para que la página nueva se vea
 * desde su borde.
 */
export function createWheelPager(
  threshold = WHEEL_TURN_THRESHOLD_PX,
  gestureGapMs = WHEEL_GESTURE_GAP_MS,
): WheelPager {
  let lastWheelAt = Number.NEGATIVE_INFINITY;
  let armed: 'forward' | 'backward' | null = null;
  let accumulated = 0;
  let swallowing = false;

  return {
    onWheel(deltaY, edges, now) {
      const gap = now - lastWheelAt;
      lastWheelAt = now;
      if (swallowing) {
        if (gap < gestureGapMs) return 'swallow';
        swallowing = false;
      }
      if (deltaY === 0) return null;
      const direction = deltaY > 0 ? 'forward' : 'backward';
      const atEdge = direction === 'forward' ? edges.atEnd : edges.atStart;
      if (!atEdge) {
        armed = null;
        accumulated = 0;
        return null;
      }
      if (armed !== direction) {
        if (gap < gestureGapMs) return null;
        armed = direction;
        accumulated = 0;
      }
      accumulated += Math.abs(deltaY);
      if (accumulated < threshold) return null;
      armed = null;
      accumulated = 0;
      swallowing = true;
      return direction;
    },
    reset() {
      armed = null;
      accumulated = 0;
    },
  };
}

const WHEEL_LINE_PX = 16;

/** Normaliza el delta de un WheelEvent a píxeles. */
export function wheelDeltaPx(deltaY: number, deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return deltaY * WHEEL_LINE_PX;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}
