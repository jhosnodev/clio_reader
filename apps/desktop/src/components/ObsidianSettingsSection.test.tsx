// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@clio-reader/i18n';

import { ObsidianSettingsSection } from './ObsidianSettingsSection';

const OFF: ObsidianState = { folder: null, vault: '', error: null };
const ON: ObsidianState = { folder: '/export', vault: 'Mi vault', error: null };

describe('ObsidianSettingsSection', () => {
  const obsidian = {
    getSettings: vi.fn<() => Promise<ObsidianState>>(),
    chooseFolder: vi.fn<() => Promise<ObsidianState>>(),
    disable: vi.fn<() => Promise<ObsidianState>>(),
    setVault: vi.fn<(vault: string) => Promise<ObsidianState>>(),
  };
  const onChange = vi.fn<(settings: ObsidianState) => void>();
  let container: HTMLElement;
  let root: Root;

  const render = async (settings: ObsidianState): Promise<void> => {
    obsidian.getSettings.mockResolvedValue(settings);
    await act(async () => root.render(<ObsidianSettingsSection onChange={onChange} />));
  };
  const button = (label: string): HTMLButtonElement | undefined =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label);
  const click = (label: string): Promise<void> => act(async () => button(label)!.click());
  const input = (): HTMLInputElement | null => container.querySelector('input');
  const type = (value: string): Promise<void> =>
    act(async () => {
      // React ignora los cambios hechos con el setter del propio elemento.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input(),
        value,
      );
      input()!.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const blur = (): Promise<void> =>
    act(async () => void input()!.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.assign(window, { electronAPI: { obsidian } });
    setLocale('es');
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sin carpeta solo ofrece elegir una', async () => {
    await render(OFF);
    expect(button('Elegir carpeta')).toBeDefined();
    expect(button('Desactivar')).toBeUndefined();
    expect(input()).toBeNull();
  });

  it('al elegir carpeta la muestra y avisa a la vista de notas', async () => {
    await render(OFF);
    obsidian.chooseFolder.mockResolvedValue({ ...OFF, folder: '/export' });
    await click('Elegir carpeta');
    expect(container.textContent).toContain('/export');
    expect(input()!.value).toBe('');
    expect(onChange.mock.calls).toEqual([[{ ...OFF, folder: '/export' }]]);
  });

  it('muestra los ajustes guardados y permite desactivar', async () => {
    await render(ON);
    expect(container.textContent).toContain('/export');
    expect(input()!.value).toBe('Mi vault');
    obsidian.disable.mockResolvedValue({ ...ON, folder: null });
    await click('Desactivar');
    expect(container.textContent).not.toContain('/export');
    expect(onChange).toHaveBeenCalledWith({ ...ON, folder: null });
  });

  it('muestra el error de la última exportación', async () => {
    await render({ ...ON, error: 'disco lleno' });
    expect(container.querySelector('[role=alert]')!.textContent).toBe(
      'No se pudo exportar: disco lleno',
    );
  });

  it('guarda el vault al salir del campo, solo si cambió', async () => {
    await render(ON);
    await type(' Mi vault ');
    await blur();
    expect(obsidian.setVault).not.toHaveBeenCalled();
    obsidian.setVault.mockResolvedValue({ ...ON, vault: 'Otro' });
    await type('Otro');
    expect(obsidian.setVault).not.toHaveBeenCalled();
    await blur();
    expect(obsidian.setVault.mock.calls).toEqual([['Otro']]);
  });

  it('Enter guarda el vault una sola vez', async () => {
    await render(ON);
    obsidian.setVault.mockResolvedValue({ ...ON, vault: 'Otro' });
    input()!.focus();
    await type('Otro');
    await act(
      async () =>
        void input()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    );
    expect(obsidian.setVault.mock.calls).toEqual([['Otro']]);
  });

  it('un clic justo después de escribir el vault no se pierde', async () => {
    await render(ON);
    let saved = (_state: ObsidianState): void => {};
    obsidian.setVault.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    obsidian.disable.mockResolvedValue({ ...ON, folder: null, vault: 'Otro' });
    await type('Otro');
    await blur();
    await click('Desactivar');
    expect(obsidian.disable).not.toHaveBeenCalled();
    await act(async () => saved({ ...ON, vault: 'Otro' }));
    expect(obsidian.disable).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain('/export');
  });

  it('bloquea los botones mientras el selector está abierto', async () => {
    await render(ON);
    let close = (_state: ObsidianState): void => {};
    obsidian.chooseFolder.mockReturnValue(new Promise((resolve) => (close = resolve)));
    await click('Elegir carpeta');
    expect(button('Elegir carpeta')!.disabled).toBe(true);
    expect(button('Desactivar')!.disabled).toBe(true);
    await act(async () => close(ON));
    expect(button('Desactivar')!.disabled).toBe(false);
  });

  it('si algo falla conserva lo que había y se puede reintentar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(ON);
    obsidian.disable.mockRejectedValueOnce(new Error('sin permiso'));
    await click('Desactivar');
    expect(container.textContent).toContain('/export');
    expect(onChange).not.toHaveBeenCalled();
    obsidian.disable.mockResolvedValue(OFF);
    await click('Desactivar');
    expect(container.textContent).not.toContain('/export');
  });

  it('no muestra nada si no se pueden leer los ajustes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    obsidian.getSettings.mockRejectedValue(new Error('x'));
    await act(async () => root.render(<ObsidianSettingsSection onChange={onChange} />));
    expect(container.textContent).toBe('');
  });
});
