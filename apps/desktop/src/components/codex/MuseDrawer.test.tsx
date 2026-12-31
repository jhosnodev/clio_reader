// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@clio-reader/i18n';

import { MuseDrawer } from './MuseDrawer';

describe('MuseDrawer', () => {
  const onClose = vi.fn();
  let opener: HTMLButtonElement;
  let container: HTMLElement;
  let root: Root;

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    setLocale('es');
    onClose.mockReset();
    opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    await act(async () => root.render(<MuseDrawer onClose={onClose} />));
  });
  afterEach(() => {
    container.remove();
    opener.remove();
  });

  it('lleva el foco a Cerrar y lo devuelve al salir', async () => {
    expect(document.activeElement?.textContent).toBe('Cerrar');
    await act(async () => root.unmount());
    expect(document.activeElement).toBe(opener);
  });

  it('se cierra con Escape y con el botón', async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await act(async () => container.querySelector('button')!.click());
    expect(onClose).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
  });
});
