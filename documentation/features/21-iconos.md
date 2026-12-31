# 21 — Iconos de Clio

## Qué es

49 iconos propios en pixel art, compartidos por escritorio y móvil. Cada uno es una rejilla de
16 × 16 y una sola tinta, así que toman el color del tema.

## Dónde se dibujan

| Superficie                       | Cómo                                                                      |
| -------------------------------- | ------------------------------------------------------------------------- |
| Datos (única fuente)             | `packages/icons/src/glyphs.ts`                                            |
| Biblioteca de escritorio (React) | `<Icon name="search" />`, `apps/desktop/src/components/Icon.tsx`          |
| Lector (escritorio y móvil)      | `<i data-icon="search"></i>` en `reader.html`, o `iconSvg()` en código    |
| Pantallas nativas de móvil       | `<Icon name="search" color="…" />`, `apps/mobile/src/components/Icon.tsx` |

Móvil usa PNG blancos teñidos con `tintColor`: React Native no dibuja SVG sin una dependencia
nativa más.

## Tamaños

- **16** junto a texto.
- **32** en barras de escritorio; **24** en móvil, donde la densidad de pantalla lo permite.
- **48** en pantallas vacías.

Con otros tamaños los píxeles salen desiguales.

## Cambiar o añadir un icono

1. Edita su rejilla en `glyphs.ts` (`#` pinta, `.` deja vacío).
2. Ejecuta `pnpm --filter @clio-reader/mobile generate-icons` para rehacer los PNG de móvil.

Si se olvida el paso 2, falla `apps/mobile/tests/icon-assets.test.ts`.

## Reglas

- El icono nunca va solo sin nombre: el botón lleva `aria-label` o `title`, y el dibujo se oculta
  a los lectores de pantalla.
- Zen son las cuatro esquinas de la pantalla; no usar otra metáfora.
- El marcador es contorno (`bookmark`) si la página no está marcada y relleno
  (`bookmark-filled`) si lo está.
