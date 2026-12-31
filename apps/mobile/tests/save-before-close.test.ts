import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveBeforeClose } from '../src/reader/save-before-close';

describe('saveBeforeClose', () => {
  afterEach(() => vi.useRealTimers());

  it('guarda la posición que llega al cerrar, no la anterior', async () => {
    let page = 1;
    const saved: number[] = [];
    await saveBeforeClose({
      flush: async () => {
        await Promise.resolve();
        page = 2;
      },
      save: async () => void saved.push(page),
      timeoutMs: 1000,
    });
    expect(saved).toEqual([2]);
  });

  it('si el lector no responde, guarda al vencer el plazo', async () => {
    vi.useFakeTimers();
    const save = vi.fn(async () => {});
    const done = saveBeforeClose({ flush: () => new Promise(() => {}), save, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(save).toHaveBeenCalledOnce();
  });

  it('guarda aunque falle la petición al lector', async () => {
    const save = vi.fn(async () => {});
    await saveBeforeClose({ flush: () => Promise.reject(new Error('x')), save, timeoutMs: 1000 });
    expect(save).toHaveBeenCalledOnce();
  });
});
