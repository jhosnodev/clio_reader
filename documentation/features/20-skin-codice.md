# 20 — Skin Códice (biblioteca de escritorio y lector)

## Qué es

La biblioteca de escritorio pasa a ser un códice en pixel art: marco de cuerda, capitular,
índice numerado y portadas propias para los libros sin imagen. Se tiñe con la paleta activa.

El lector usa la misma skin en escritorio y móvil: es el mismo `reader.html`.

**Fuera de alcance por ahora:** las pantallas nativas de móvil (biblioteca, notas, ajustes).

## Piezas

| Pieza                         | Dónde                                               |
| ----------------------------- | --------------------------------------------------- |
| Base común: fuentes y cuerda  | `apps/desktop/src/codex-base.css`                   |
| Estilos de la biblioteca      | `apps/desktop/src/codex.css`                        |
| Estilos del lector            | `apps/desktop/src/reader.css`                       |
| Fuentes de lectura            | `apps/desktop/src/reading-fonts.css`                |
| Título gótico y capitular     | `apps/desktop/src/reader-ornaments.ts`              |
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
- **`--cx-accent` y `--cx-on-accent`** salen de `readableAccent()` (`packages/themes`): parten de `gold`
  y se ajustan solo si no llegan a 4.5:1 (hoy pasa en el modo claro común y en Violet).
- **Las máscaras se incrustan** (`?inline` o por debajo de 4 KB): Chromium no carga una
  `mask-image` desde `file://`, que es como abre la app instalada.
- La fuente Digicode solo tiene A–Z. `toDigicode()` quita tildes, ñ, cifras y signos.

## Lector

- **La hoja tiene colores propios** (Papel, Sepia, Noche) y no depende de la paleta ni del modo de
  la app. El marco, las barras y los paneles sí siguen la paleta.
- **Ancho máximo de la hoja: 720 px**, márgenes incluidos. PDF y CBZ usan todo el ancho.
- **Panel:** al lado de la hoja desde 1000 px, encima por la derecha hasta 640 px y como hoja
  inferior en móvil, donde sus botones pasan a la barra de abajo.
- **Capitular y título gótico** solo añaden clases al primer título y a su primer párrafo. No cambian
  el texto, porque las notas se anclan por posición. No hay capitular en párrafos cortos, diálogos,
  citas ni alfabetos no latinos.
- **Las fuentes se esperan antes de mostrar el libro** (1,5 s como máximo): si llegan después,
  cambia la altura del texto y se pierde la posición.
- Cada `mask` lleva su `-webkit-mask`: sin ella, un WebView anterior a Chromium 120 pintaría un
  bloque sólido encima de la hoja.

## Licencias

| Recurso                   | Licencia                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Jacquard 24 y Jersey 15   | SIL OFL 1.1 (`assets/codex/fonts/*-OFL.txt`)                                                                            |
| Fraunces y Hanken Grotesk | SIL OFL 1.1 (`assets/codex/fonts/*-OFL.txt`)                                                                            |
| Digicode                  | **Por confirmar.** Sin autor en el archivo; su texto dice «Free for your creation» y fonts2u la lista como uso personal |
| Grabado de Clío           | Dominio público (Goltzius, h. 1592, National Gallery of Art)                                                            |

Si Digicode no se puede redistribuir, basta con sustituir `assets/codex/fonts/digicode.ttf`.
