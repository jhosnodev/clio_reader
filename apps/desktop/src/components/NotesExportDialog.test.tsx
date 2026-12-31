// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@clio-reader/i18n';

import { NotesExportDialog } from './NotesExportDialog';

const ON: ObsidianState = { folder: '/export', vault: 'Mi vault', error: null };

describe('NotesExportDialog', () => {
  const setVault = vi.fn<(vault: string) => Promise<ObsidianState>>();
  const onClose = vi.fn<() => void>();
  const onExport = vi.fn<() => Promise<void>>();
  let container: HTMLElement;
  let root: Root;

  const buttons = (): HTMLButtonElement[] => [...container.querySelectorAll('button')];
  const button = (label: string): HTMLButtonElement =>
    buttons().find((item) => item.textContent === label)!;
  const escape = (): Promise<void> =>
    act(
      async () =>
        void (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        ),
    );

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.assign(window, {
      electronAPI: { obsidian: { getSettings: () => Promise.resolve(ON), setVault } },
    });
    setLocale('es');
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    await act(async () =>
      root.render(
        <NotesExportDialog
          open
          bookTitle="Libro"
          onExportMarkdown={onExport}
          onImportMarkdown={() => {}}
          onObsidianChange={() => {}}
          onClose={onClose}
        />,
      ),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('termina con un botón Cerrar que cierra el diálogo', async () => {
    expect(buttons().at(-1)!.textContent).toBe('Cerrar');
    await act(async () => button('Cerrar').click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Escape cierra y guarda el vault a medio escribir', async () => {
    setVault.mockResolvedValue({ ...ON, vault: 'Otro' });
    const input = container.querySelector('input')!;
    input.focus();
    await act(async () => {
      // React ignora los cambios hechos con el setter del propio elemento.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'Otro',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await escape();
    expect(setVault.mock.calls).toEqual([['Otro']]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('no se puede cerrar mientras exporta', async () => {
    let finish = (): void => {};
    onExport.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await act(async () => button('Exportar MD').click());
    expect(button('Cerrar').disabled).toBe(true);
    await escape();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(onClose).toHaveBeenCalledOnce();
  });
});
