import { describe, expect, it } from 'vitest';
import {
  chapterBoundaryScrollTop,
  MAX_WINDOW_CHAPTERS,
  initialWindow,
  preloadAction,
  sectionIndexAt,
  sectionProgressRatio,
  trimPlan,
  type SectionBox,
} from './reader-continuous';

function box(index: number, top: number, end: number): SectionBox {
  return { index, top, end };
}

describe('initialWindow', () => {
  it('centra la ventana con un capítulo de contexto por encima', () => {
    expect(initialWindow(5, 15)).toEqual({ first: 4, last: 7 });
  });

  it('carga desde el inicio cuando el foco es el primer capítulo', () => {
    expect(initialWindow(0, 15)).toEqual({ first: 0, last: 3 });
  });

  it('recorta el final para no pasarse del libro', () => {
    expect(initialWindow(14, 15)).toEqual({ first: 11, last: 14 });
  });

  it('respeta el máximo cuando el libro es corto', () => {
    expect(initialWindow(0, 2)).toEqual({ first: 0, last: 1 });
    expect(initialWindow(1, 3)).toEqual({ first: 0, last: 2 });
  });

  it('recorta el foco fuera de rango', () => {
    expect(initialWindow(-5, 10)).toEqual({ first: 0, last: 3 });
    expect(initialWindow(99, 10)).toEqual({ first: 6, last: 9 });
  });

  it('devuelve ventana vacía sin capítulos', () => {
    expect(initialWindow(0, 0)).toEqual({ first: 0, last: -1 });
  });

  it('la ventana nunca supera el máximo', () => {
    for (let count = 1; count <= 20; count++) {
      for (let order = 0; order < count; order++) {
        const range = initialWindow(order, count);
        expect(range.last - range.first + 1).toBeLessThanOrEqual(MAX_WINDOW_CHAPTERS);
        expect(range.first).toBeGreaterThanOrEqual(0);
        expect(range.last).toBeLessThanOrEqual(count - 1);
        expect(order).toBeGreaterThanOrEqual(range.first);
        expect(order).toBeLessThanOrEqual(range.last);
      }
    }
  });
});

describe('sectionIndexAt', () => {
  const sections = [box(0, 0, 110), box(1, 110, 260), box(2, 260, 400)];

  it('encuentra la sección que contiene la posición de lectura', () => {
    expect(sectionIndexAt(sections, 0)).toBe(0);
    expect(sectionIndexAt(sections, 99)).toBe(0);
    expect(sectionIndexAt(sections, 150)).toBe(1);
    expect(sectionIndexAt(sections, 399)).toBe(2);
  });

  it('al saltar al inicio de una sección, el redondeo de scrollTop no cae en la anterior', () => {
    const fractional = [box(0, 0, 110.4), box(1, 110.4, 260)];
    expect(sectionIndexAt(fractional, 110)).toBe(1);
    expect(sectionIndexAt(fractional, 109)).toBe(0);
  });

  it('el hueco entre secciones pertenece a la anterior', () => {
    expect(sectionIndexAt(sections, 105)).toBe(0);
    expect(sectionIndexAt(sections, 255)).toBe(1);
  });

  it('las posiciones más allá del final caen en la última', () => {
    expect(sectionIndexAt(sections, 5000)).toBe(2);
  });

  it('sin secciones devuelve -1', () => {
    expect(sectionIndexAt([], 10)).toBe(-1);
  });
});

describe('sectionProgressRatio', () => {
  it('mapea el recorrido de la sección a 0..1', () => {
    const section = box(0, 0, 1000);
    expect(sectionProgressRatio(section, 0, 200)).toBe(0);
    expect(sectionProgressRatio(section, 400, 200)).toBeCloseTo(0.5);
    expect(sectionProgressRatio(section, 800, 200)).toBe(1);
  });

  it('el contenido que cabe en el viewport cuenta como leído', () => {
    const section = box(0, 0, 150);
    expect(sectionProgressRatio(section, 0, 200)).toBe(1);
  });

  it('recorta por debajo de 0 y por encima de 1', () => {
    const section = box(10, 100, 500);
    expect(sectionProgressRatio(section, 0, 100)).toBe(0);
    expect(sectionProgressRatio(section, 999, 100)).toBe(1);
  });
});

describe('preloadAction', () => {
  const sections = [box(0, 0, 1000), box(1, 1000, 2000)];
  const base = { sections, count: 10, viewportHeight: 500 };

  it('pide el siguiente capítulo al acercarse al final de la ventana', () => {
    expect(preloadAction({ ...base, readingY: 1300, window: { first: 0, last: 1 } })).toBe(
      'append',
    );
    expect(
      preloadAction({ ...base, readingY: 1500, window: { first: 0, last: 1 }, marginPx: 0 }),
    ).toBe('append');
  });

  it('no pide nada al llegar al final del libro', () => {
    expect(preloadAction({ ...base, readingY: 1900, window: { first: 0, last: 9 } })).toBe('none');
  });

  it('pide el capítulo anterior al acercarse al inicio de la ventana', () => {
    expect(preloadAction({ ...base, readingY: 100, window: { first: 1, last: 3 } })).toBe(
      'prepend',
    );
    expect(
      preloadAction({ ...base, readingY: 50, window: { first: 1, last: 3 }, marginPx: 100 }),
    ).toBe('prepend');
  });

  it('no pide nada en el centro de la ventana ni en los extremos del libro', () => {
    expect(preloadAction({ ...base, readingY: 700, window: { first: 0, last: 3 } })).toBe('none');
    expect(preloadAction({ ...base, readingY: 100, window: { first: 0, last: 3 } })).toBe('none');
    expect(preloadAction({ ...base, readingY: 1900, window: { first: 8, last: 9 } })).toBe('none');
  });

  it('sin secciones cargadas no hace nada', () => {
    expect(
      preloadAction({
        ...base,
        sections: [],
        readingY: 0,
        window: { first: 0, last: -1 },
      }),
    ).toBe('none');
  });
});

describe('trimPlan', () => {
  const tall = [
    box(0, 0, 1000),
    box(1, 1000, 2000),
    box(2, 2000, 3000),
    box(3, 3000, 4000),
    box(4, 4000, 5000),
  ];

  it('no descarga nada dentro del máximo', () => {
    expect(
      trimPlan({
        window: { first: 0, last: 3 },
        current: 1,
        sections: tall.slice(0, 4),
        viewportTop: 1100,
        viewportBottom: 1600,
      }),
    ).toEqual([]);
  });

  it('descarta el extremo más lejano que está fuera del viewport', () => {
    expect(
      trimPlan({
        window: { first: 0, last: 4 },
        current: 2,
        sections: tall,
        viewportTop: 2100,
        viewportBottom: 2600,
      }),
    ).toEqual([0]);
    expect(
      trimPlan({
        window: { first: 0, last: 4 },
        current: 2,
        sections: tall,
        viewportTop: 2100,
        viewportBottom: 2600,
      }),
    ).not.toContain(2);
  });

  it('descarga por ambos extremos hasta respetar el máximo', () => {
    const drops = trimPlan({
      window: { first: 0, last: 5 },
      current: 2,
      sections: [...tall, box(5, 5000, 6000)],
      viewportTop: 2100,
      viewportBottom: 2600,
      max: 4,
    });
    expect(drops).toHaveLength(2);
    expect(drops).toContain(0);
    expect(drops).toContain(5);
    expect(drops).not.toContain(2);
  });

  it('no toca secciones que se ven en pantalla', () => {
    const small = [
      box(0, 0, 300),
      box(1, 300, 600),
      box(2, 600, 900),
      box(3, 900, 1200),
      box(4, 1200, 1500),
    ];
    expect(
      trimPlan({
        window: { first: 0, last: 4 },
        current: 2,
        sections: small,
        viewportTop: 100,
        viewportBottom: 1400,
      }),
    ).toEqual([]);
  });

  it('el tope duro evita el crecimiento sin límite', () => {
    const many = Array.from({ length: 12 }, (_, i) => box(i, i * 100, (i + 1) * 100));
    const drops = trimPlan({
      window: { first: 0, last: 11 },
      current: 5,
      sections: many,
      viewportTop: 510,
      viewportBottom: 590,
      max: 4,
    });
    expect(drops.length).toBeGreaterThanOrEqual(6);
    expect(drops).not.toContain(5);
  });

  it('nunca descarga el capítulo actual', () => {
    const drops = trimPlan({
      window: { first: 2, last: 6 },
      current: 2,
      sections: [
        box(2, 0, 100),
        box(3, 100, 200),
        box(4, 200, 300),
        box(5, 300, 400),
        box(6, 400, 500),
      ],
      viewportTop: 0,
      viewportBottom: 350,
      max: 4,
    });
    expect(drops).not.toContain(2);
    expect(drops).toContain(6);
  });
});

describe('chapterBoundaryScrollTop', () => {
  const sections = [box(0, 0, 600), box(1, 600, 3000), box(2, 3000, 5000)];
  const vh = 500;

  it('va al inicio y al final del capítulo visible', () => {
    expect(chapterBoundaryScrollTop(sections, 1500, vh, 'start')).toBe(600);
    expect(chapterBoundaryScrollTop(sections, 1500, vh, 'end')).toBe(2500);
  });

  it('si el borde ya está a la vista, salta al del capítulo vecino', () => {
    expect(chapterBoundaryScrollTop(sections, 600, vh, 'start')).toBe(0);
    expect(chapterBoundaryScrollTop(sections, 2500, vh, 'end')).toBe(4500);
    expect(chapterBoundaryScrollTop(sections, 450, vh, 'end')).toBe(2500);
  });

  it('se queda en el borde de la ventana cargada', () => {
    expect(chapterBoundaryScrollTop(sections, 0, vh, 'start')).toBe(0);
    expect(chapterBoundaryScrollTop(sections, 4500, vh, 'end')).toBe(4500);
    expect(chapterBoundaryScrollTop([], 0, vh, 'end')).toBeNull();
  });
});
