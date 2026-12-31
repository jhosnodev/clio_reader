# Rangos válidos de preferencias del lector

| Campo                             | Valor                                     |
| --------------------------------- | ----------------------------------------- |
| **Nombre**                        | clio_reader — Rangos de preferencias      |
| **Fecha de creación**             | 30 de diciembre de 2026                   |
| **Fecha de última actualización** | 30 de diciembre de 2026                   |
| **Estado**                        | Implementado                              |
| **Issue**                         | #23                                       |
| **Fuente de verdad**              | `packages/domain/src/index.ts` (dominio)  |
| **UI**                            | `apps/desktop/src/reader-prefs.ts` y HTML |

## 1. Propósito

Reúne en un solo lugar los rangos válidos, valores por defecto y pasos de UI de
`ReaderPreferences` y de los valores numéricos asociados a la lectura. El
dominio valida antes de persistir (`validateReaderPreferences`); la UI del
lector puede ofrecer un subconjunto más estrecho del rango de dominio.

## 2. Preferencias de lectura (`ReaderPreferences`)

| Campo              | Rango de dominio                         | Default   | Control en el lector (desktop)                  | Validación / normalización                               |
| ------------------ | ---------------------------------------- | --------- | ----------------------------------------------- | -------------------------------------------------------- |
| `fontScale`        | 0.8 – 2.0                                | 1.0       | Stepper `−`/`+`, paso 0.05 (≈1 px)              | `validateReaderPreferences`, `stepFontScale`             |
| `lineHeight`       | 1.0 – 2.5                                | 1.5       | 3 botones: Compacto 1.55, Normal 1.75, Amplio 2 | `validateReaderPreferences`                              |
| `margin`           | 8 – 120 px (entero)                      | 48        | Slider `#margin-range`, paso 2                  | `MIN/MAX/DEFAULT_READER_MARGIN`, `normalizeReaderMargin` |
| `theme`            | `light` · `dark` · `sepia` · `custom`    | `light`   | Papel / Sepia / Noche                           | Tipo TypeScript                                          |
| `fontFamily`       | `system` · `serif` · `sans` · `dyslexic` | `system`  | Serif / Sans                                    | Tipo TypeScript                                          |
| `readingDirection` | `ltr` · `rtl`                            | `ltr`     | Sin control en UI                               | Tipo TypeScript                                          |
| `backgroundColor`  | Hex `#rgb` … `#rrggbbaa`                 | `#ffffff` | Sin control directo (sigue la paleta, ADR 0003) | `assertColor`                                            |
| `foregroundColor`  | Hex                                      | `#1f2937` | Idem                                            | `assertColor`                                            |
| `accentColor`      | Hex                                      | `#2563eb` | Idem                                            | `assertColor`                                            |

Los defaults son `DEFAULT_READER_PREFERENCES` en `packages/domain`.

### 2.1 Tamaño de letra en píxeles

El lector convierte `fontScale` a píxeles con `pixelSizeFor`: base **19 px**,
redondeado y limitado a **14 – 28 px**. Por eso:

- `fontScale` 0.8 → 15 px; 1.0 → 19 px.
- A partir de `fontScale` ≈ 1.45 el texto ya mide 28 px y no crece más, aunque
  el dominio acepte hasta 2.0.

### 2.2 Interlineado

El dominio acepta cualquier valor de 1.0 a 2.5, pero la UI solo ofrece tres.
Un valor guardado fuera de esos tres se muestra en el botón más cercano
(`lineHeightToButton`: ≤ 1.6 → Compacto, < 1.9 → Normal, resto → Amplio).

### 2.3 Márgenes

- Valores fuera de rango se recortan a 8 – 120 y se redondean (`normalizeReaderMargin`, `marginToPx`).
- SQLite guarda `margin` como texto numérico (`"48"`) y se normaliza a número al leer.
- Valores legacy: `compact` → 16, `comfortable` → 48, `wide` → 96.

## 3. Colores

- El dominio solo acepta hexadecimal: `/^#[0-9a-f]{3,8}$/i` (`assertColor`).
  Aplica a los colores de `ReaderPreferences` y a `Highlight.color`.
- En la UI se usan CSS vars (`var(--gold)`, `var(--tx-lo)`, …); los colores
  literales solo viven en las definiciones de temas y paletas
  (ver [`STYLE-GUIDE.md`](STYLE-GUIDE.md)).
- Contraste mínimo de texto: **WCAG AA 4.5:1** en cada paleta y tema.

## 4. Otros valores numéricos

| Campo     | Rango                         | Default | Normalización                                 |
| --------- | ----------------------------- | ------- | --------------------------------------------- |
| `percent` | 0 – 1 (fracción; la UI × 100) | 0       | `normalizePercent` recorta; no finito → error |
| `rank`    | 0 – 5 en pasos de 0.5         | —       | `normalizeRank` recorta y redondea a 0.5      |

## 5. Al cambiar un rango

1. Cambiar la constante o la validación en `packages/domain` y sus tests.
2. Ajustar la UI (`reader-prefs.ts`, atributos `min`/`max`/`step` en `reader.html`).
3. Si cambia el formato guardado, añadir migración (ver [`diseño-de-DB-uso.md`](diseño-de-DB-uso.md)).
4. Actualizar este documento y el resumen de `AGENTS.md` §12.
