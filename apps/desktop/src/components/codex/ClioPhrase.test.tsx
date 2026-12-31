// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIO_PHRASES, setLocale, toDigicode } from '@clio-reader/i18n';

import { ClioPhrase } from './ClioPhrase';

describe('ClioPhrase', () => {
  let container: HTMLElement;
  let root: Root;
  const button = (): HTMLButtonElement => container.querySelector('button')!;
  const click = (): Promise<void> => act(async () => button().click());

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    setLocale('es');
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    await act(async () => root.render(<ClioPhrase initialIndex={40} />));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('se descifra al pulsar y luego pasa a otra frase en Digicode', async () => {
    expect(button().textContent).toBe('Yo velo Tu lee');
    await click();
    expect(button().textContent).toBe('Yo velo. Tú lee.');
    await click();
    expect(button().textContent).not.toBe('Yo velo Tu lee');
    expect(CLIO_PHRASES.es.map(toDigicode)).toContain(button().textContent);
  });

  it('dice la frase legible a un lector de pantalla sin descifrarla', () => {
    expect(button().getAttribute('aria-label')).toContain('Yo velo. Tú lee.');
  });

  it('cambia de idioma con la app', async () => {
    await act(async () => setLocale('en'));
    expect(button().textContent).toBe('I keep watch You read');
  });
});
