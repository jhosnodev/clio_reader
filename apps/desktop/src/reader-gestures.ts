export const EDGE_ZONE_PX = 64;
export const START_SLOP_PX = 12;
export const DRAG_SPAN_RATIO = 0.5;
export const COMMIT_PROGRESS = 0.5;
export const COMMIT_VELOCITY_PX_MS = 0.3;
export const EDGE_STEAL_WINDOW_MS = 2000;

export type DragMode = 'open' | 'close';

export type MoveDecision = 'undecided' | 'horizontal' | 'vertical';

export function isInEdgeZone(x: number, viewportWidth: number): boolean {
  return x >= viewportWidth - EDGE_ZONE_PX;
}

export function classifyMove(startX: number, startY: number, x: number, y: number): MoveDecision {
  const dx = x - startX;
  const dy = y - startY;
  if (Math.abs(dx) < START_SLOP_PX && Math.abs(dy) < START_SLOP_PX) return 'undecided';
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
}

/** Delta orientado al completar el gesto: positivo = avanzar hacia el estado final. */
export function effectiveDelta(dx: number, mode: DragMode): number {
  return mode === 'open' ? -dx : dx;
}

export function dragProgress(effectiveDx: number, viewportWidth: number): number {
  const span = viewportWidth * DRAG_SPAN_RATIO;
  if (span <= 0) return 0;
  if (effectiveDx <= 0) return 0;
  if (effectiveDx >= span) return 1;
  return effectiveDx / span;
}

export function gestureVelocity(effectiveDx: number, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return effectiveDx / elapsedMs;
}

export function shouldCommit(progress: number, velocityPxMs: number): boolean {
  if (progress >= COMMIT_PROGRESS) return true;
  return velocityPxMs >= COMMIT_VELOCITY_PX_MS;
}

export type BackAction = 'close-drawer' | 'open-drawer' | 'exit-zen' | 'close-reader';

/**
 * Decide qué hace el botón/gesto back del sistema en el lector.
 * - Drawer abierto → cerrarlo (primera prioridad).
 * - Robo de gesto reciente en el borde derecho → abrir el drawer (el sistema
 *   reclamó el swipe que el usuario quería para abrir el panel).
 * - Modo Zen activo → salir de Zen sin cerrar el libro.
 * - En otro caso → cerrar el lector (comportamiento estándar de Android).
 */
export function resolveBackAction(input: {
  readonly drawerOpen: boolean;
  readonly zenActive?: boolean;
  readonly edgeStealAt: number;
  readonly now: number;
  readonly windowMs?: number;
}): BackAction {
  if (input.drawerOpen) return 'close-drawer';
  const windowMs = input.windowMs ?? EDGE_STEAL_WINDOW_MS;
  if (input.edgeStealAt > 0 && input.now - input.edgeStealAt <= windowMs) return 'open-drawer';
  if (input.zenActive) return 'exit-zen';
  return 'close-reader';
}
