import { describe, expect, it } from 'vitest';
import {
  COMMIT_PROGRESS,
  EDGE_STEAL_WINDOW_MS,
  classifyMove,
  dragProgress,
  effectiveDelta,
  gestureVelocity,
  isInEdgeZone,
  resolveBackAction,
  shouldCommit,
} from './reader-gestures';

describe('isInEdgeZone', () => {
  it('acepta puntos dentro de la zona del borde derecho', () => {
    expect(isInEdgeZone(1016, 1080)).toBe(true);
    expect(isInEdgeZone(1080, 1080)).toBe(true);
    expect(isInEdgeZone(1015, 1080)).toBe(false);
    expect(isInEdgeZone(500, 1080)).toBe(false);
  });
});

describe('classifyMove', () => {
  it('queda undecided bajo el slop inicial', () => {
    expect(classifyMove(100, 100, 108, 105)).toBe('undecided');
    expect(classifyMove(100, 100, 100, 100)).toBe('undecided');
  });

  it('clasifica horizontal cuando domina dx', () => {
    expect(classifyMove(100, 100, 140, 105)).toBe('horizontal');
    expect(classifyMove(100, 100, 60, 90)).toBe('horizontal');
  });

  it('clasifica vertical cuando domina dy (o empate)', () => {
    expect(classifyMove(100, 100, 105, 150)).toBe('vertical');
    expect(classifyMove(100, 100, 120, 120)).toBe('vertical');
  });
});

describe('effectiveDelta', () => {
  it('invierte el dx en modo open (el panel entra desde la derecha)', () => {
    expect(effectiveDelta(-80, 'open')).toBe(80);
    expect(effectiveDelta(80, 'open')).toBe(-80);
  });

  it('conserva el dx en modo close (el panel sale hacia la derecha)', () => {
    expect(effectiveDelta(80, 'close')).toBe(80);
    expect(effectiveDelta(-80, 'close')).toBe(-80);
  });
});

describe('dragProgress', () => {
  it('mapea el delta al ancho de la pantalla con tope en 1', () => {
    expect(dragProgress(0, 1000)).toBe(0);
    expect(dragProgress(-10, 1000)).toBe(0);
    expect(dragProgress(250, 1000)).toBeCloseTo(0.5);
    expect(dragProgress(500, 1000)).toBe(1);
    expect(dragProgress(900, 1000)).toBe(1);
  });

  it('devuelve 0 con ancho invalido', () => {
    expect(dragProgress(100, 0)).toBe(0);
  });
});

describe('gestureVelocity', () => {
  it('calcula px/ms y protege contra tiempo cero', () => {
    expect(gestureVelocity(100, 200)).toBeCloseTo(0.5);
    expect(gestureVelocity(100, 0)).toBe(0);
  });
});

describe('shouldCommit', () => {
  it('commitea por progreso suficiente aunque la velocidad sea baja', () => {
    expect(shouldCommit(COMMIT_PROGRESS, 0)).toBe(true);
    expect(shouldCommit(0.9, -1)).toBe(true);
  });

  it('commitea por velocidad alta con progreso parcial', () => {
    expect(shouldCommit(0.3, 0.4)).toBe(true);
  });

  it('cancela con progreso bajo y velocidad baja o negativa', () => {
    expect(shouldCommit(0.49, 0.1)).toBe(false);
    expect(shouldCommit(0.49, -0.5)).toBe(false);
    expect(shouldCommit(0, 0)).toBe(false);
  });
});

describe('resolveBackAction', () => {
  it('cierra el drawer cuando está abierto (máxima prioridad)', () => {
    expect(resolveBackAction({ drawerOpen: true, edgeStealAt: 0, now: 1000 })).toBe('close-drawer');
    expect(resolveBackAction({ drawerOpen: true, edgeStealAt: 990, now: 1000 })).toBe(
      'close-drawer',
    );
  });

  it('abre el drawer si el gesto del borde derecho fue robado recientemente', () => {
    expect(resolveBackAction({ drawerOpen: false, edgeStealAt: 500, now: 1000 })).toBe(
      'open-drawer',
    );
    expect(
      resolveBackAction({
        drawerOpen: false,
        edgeStealAt: 10000 - EDGE_STEAL_WINDOW_MS,
        now: 10000,
      }),
    ).toBe('open-drawer');
  });

  it('sale de Zen antes de cerrar el lector', () => {
    expect(
      resolveBackAction({ drawerOpen: false, zenActive: true, edgeStealAt: 0, now: 1000 }),
    ).toBe('exit-zen');
    expect(
      resolveBackAction({ drawerOpen: true, zenActive: true, edgeStealAt: 0, now: 1000 }),
    ).toBe('close-drawer');
  });

  it('cierra el lector si no hubo robo de borde', () => {
    expect(resolveBackAction({ drawerOpen: false, edgeStealAt: 0, now: 1000 })).toBe(
      'close-reader',
    );
  });

  it('cierra el lector si el robo de borde expiró', () => {
    expect(
      resolveBackAction({
        drawerOpen: false,
        edgeStealAt: 10000 - EDGE_STEAL_WINDOW_MS - 1,
        now: 10000,
      }),
    ).toBe('close-reader');
  });

  it('respeta una ventana personalizada', () => {
    expect(
      resolveBackAction({ drawerOpen: false, edgeStealAt: 900, now: 1000, windowMs: 50 }),
    ).toBe('close-reader');
    expect(
      resolveBackAction({ drawerOpen: false, edgeStealAt: 900, now: 1000, windowMs: 200 }),
    ).toBe('open-drawer');
  });
});
