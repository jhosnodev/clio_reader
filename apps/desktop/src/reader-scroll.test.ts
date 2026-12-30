import { describe, expect, it } from 'vitest';

import { createWheelPager, scrollCommandForKey, wheelDeltaPx } from './reader-scroll';

const none = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };

describe('scrollCommandForKey', () => {
  it('steps through the content with arrows, page keys and space', () => {
    expect(scrollCommandForKey('ArrowDown', none)).toEqual({ kind: 'step', direction: 'forward' });
    expect(scrollCommandForKey('PageDown', none)).toEqual({ kind: 'step', direction: 'forward' });
    expect(scrollCommandForKey(' ', none)).toEqual({ kind: 'step', direction: 'forward' });
    expect(scrollCommandForKey('PageUp', none)).toEqual({ kind: 'step', direction: 'backward' });
    expect(scrollCommandForKey(' ', { ...none, shiftKey: true })).toEqual({
      kind: 'step',
      direction: 'backward',
    });
  });

  it('turns chapters or pages with left and right', () => {
    expect(scrollCommandForKey('ArrowRight', none)).toEqual({ kind: 'turn', direction: 'forward' });
    expect(scrollCommandForKey('ArrowLeft', none)).toEqual({
      kind: 'turn',
      direction: 'backward',
    });
  });

  it('maps Home/End to the chapter and Ctrl/Cmd+Home/End to the book', () => {
    expect(scrollCommandForKey('Home', none)).toEqual({
      kind: 'boundary',
      edge: 'start',
      scope: 'chapter',
    });
    expect(scrollCommandForKey('End', { ...none, ctrlKey: true })).toEqual({
      kind: 'boundary',
      edge: 'end',
      scope: 'book',
    });
    expect(scrollCommandForKey('Home', { ...none, metaKey: true })).toMatchObject({
      scope: 'book',
    });
  });

  it('leaves space to focused buttons and ignores other shortcuts', () => {
    expect(scrollCommandForKey(' ', none, true)).toBeNull();
    expect(scrollCommandForKey('ArrowDown', { ...none, ctrlKey: true })).toBeNull();
    expect(scrollCommandForKey('End', { ...none, altKey: true })).toBeNull();
    expect(scrollCommandForKey('a', none)).toBeNull();
  });
});

describe('createWheelPager', () => {
  const atEnd = { atStart: false, atEnd: true };
  const middle = { atStart: false, atEnd: false };
  const fits = { atStart: true, atEnd: true };

  it('turns the page with a new gesture that starts at the edge', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(100, atEnd, 1000)).toBe('forward');
  });

  it('never turns with the inertia of the gesture that reached the edge', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(100, middle, 0)).toBeNull();
    let t = 0;
    for (let i = 0; i < 30; i++) {
      t += 40;
      expect(pager.onWheel(100, atEnd, t)).toBeNull();
    }
    expect(pager.onWheel(100, atEnd, t + 300)).toBe('forward');
  });

  it('swallows the rest of the gesture that turned the page', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(100, atEnd, 1000)).toBe('forward');
    expect(pager.onWheel(100, middle, 1040)).toBe('swallow');
    expect(pager.onWheel(100, middle, 1080)).toBe('swallow');
    expect(pager.onWheel(100, middle, 1400)).toBeNull();
  });

  it('accumulates small touchpad deltas until the threshold', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(20, atEnd, 1000)).toBeNull();
    expect(pager.onWheel(20, atEnd, 1016)).toBeNull();
    expect(pager.onWheel(25, atEnd, 1032)).toBe('forward');
  });

  it('turns backward at the start and needs a pause between turns', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(-100, fits, 1000)).toBe('backward');
    expect(pager.onWheel(-100, fits, 1050)).toBe('swallow');
    expect(pager.onWheel(-100, fits, 1400)).toBe('backward');
  });

  it('disarms when the direction changes or the page scrolls away from the edge', () => {
    const pager = createWheelPager(60, 250);
    expect(pager.onWheel(30, atEnd, 1000)).toBeNull();
    expect(pager.onWheel(30, middle, 1010)).toBeNull();
    expect(pager.onWheel(30, atEnd, 1020)).toBeNull();
  });
});

describe('wheelDeltaPx', () => {
  it('normalizes line and page delta modes', () => {
    expect(wheelDeltaPx(3, 0, 800)).toBe(3);
    expect(wheelDeltaPx(3, 1, 800)).toBe(48);
    expect(wheelDeltaPx(1, 2, 800)).toBe(800);
  });
});
