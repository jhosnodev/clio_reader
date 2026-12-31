# 20 — Skin Códice (biblioteca de escritorio)

## Qué es

La biblioteca de escritorio pasa a ser un códice en pixel art: marco de cuerda, capitular,
índice numerado y portadas propias para los libros sin imagen. Se tiñe con la paleta activa.

**Fuera de alcance por ahora:** el lector (`reader.html`, `reader.css`) y la app móvil.

## Piezas

| Pieza                         | Dónde                                               |
| ----------------------------- | --------------------------------------------------- |
| Estilos (`cx-*`) y fuentes    | `apps/desktop/src/codex.css`                        |
| Cabecera, temas e importación | `apps/desktop/src/components/codex/CodexHeader.tsx` |
| Inicio: libro actual e índice | `apps/desktop/src/components/codex/CodexHome.tsx`   |
| Cinta y sección oculta        | `apps/desktop/src/components/codex/MuseDrawer.tsx`  |
| Frase en Digicode             | `apps/desktop/src/components/codex/ClioPhrase.tsx`  |
| Acerca de Clio                | `apps/desktop/src/components/codex/AboutView.tsx`   |
| Portadas en píxel             | `apps/desktop/src/covers.ts`                        |
| Banco de 50 frases (ES/EN)    | `packages/i18n/src/clio-phrases.ts`                 |
| Paleta Códice y contraste     | `packages/themes/src/palette.ts`, `contrast.ts`     |

## Reglas

- **Sin degradados suaves.** Las transiciones se hacen con tramado (dithering).
- **Las piezas no llevan color.** Los PNG de `assets/codex` son máscaras; el color lo pone
  `--cx-accent`. Así valen para cualquier paleta. Las portadas sí tienen color propio.
- **`--cx-accent` y `--cx-on-accent`** salen de `readableAccent()` (`themes.ts`): parten de `gold`
  y se ajustan solo si no llegan a 4.5:1 (hoy pasa en el modo claro común y en Violet).
- **Las máscaras se incrustan** (`?inline` o por debajo de 4 KB): Chromium no carga una
  `mask-image` desde `file://`, que es como abre la app instalada.
- La fuente Digicode solo tiene A–Z. `toDigicode()` quita tildes, ñ, cifras y signos.

## Licencias

| Recurso                 | Licencia                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Jacquard 24 y Jersey 15 | SIL OFL 1.1 (`assets/codex/fonts/*-OFL.txt`)                                                                            |
| Digicode                | **Por confirmar.** Sin autor en el archivo; su texto dice «Free for your creation» y fonts2u la lista como uso personal |
| Grabado de Clío         | Dominio público (Goltzius, h. 1592, National Gallery of Art)                                                            |

Si Digicode no se puede redistribuir, basta con sustituir `assets/codex/fonts/digicode.ttf`.
