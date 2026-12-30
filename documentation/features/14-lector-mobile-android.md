# Lector mobile Android (MVP A–D + anotaciones)

> **Estado:** base construida; **Etapa 3** del [roadmap](../00-vision-roadmap.md)
> (Fase 9 en curso). Alcance ampliado con **notas, resaltados y marcadores**
> (compartidos con desktop). Smoke en emulador ✅; pendiente: validación en
> dispositivo físico (memoria y carga `file://`).

## Objetivo

Reutilizar el bundle del lector de escritorio dentro de `react-native-webview`
para ofrecer un lector funcional en Android (importar, leer EPUB/PDF/CBZ/MD,
guardar progreso, anotar y marcar) sin reimplementar los renderers.

## Estado desktop (referencia)

Features de `apps/desktop` al cierre del plan móvil:

| Feature                                                                                      | Estado                              |
| -------------------------------------------------------------------------------------------- | ----------------------------------- |
| Biblioteca: importar archivos/carpetas, eliminar, rank, colección con filtros/orden/búsqueda | ✅                                  |
| Lector EPUB/PDF/CBZ/MD (webview) con paneles TOC, búsqueda, info, ajustes, modo Zen          | ✅                                  |
| Progreso con debounce + guardado al cerrar/reanudar                                          | ✅                                  |
| Preferencias globales de lectura (tema, tipografía, interlineado, márgenes)                  | ✅                                  |
| Notas + resaltados anclados al texto, vista "Notas y resaltados", export/import Markdown     | ✅                                  |
| Paletas de color + dark/light, i18n EN/ES, Feedback Core (UI + cola SQLite)                  | ✅                                  |
| Marcadores (CRUD de punta a punta)                                                           | ✅ (implementado en esta iteración) |
| Lectura continua entre capítulos EPUB/MD (ventana de 4 secciones)                            | ✅                                  |
| Preferencias por libro (UI de escritura)                                                     | ⚠️ infra existe, sin pantalla       |
| Sync de feedback / endpoint Worker                                                           | ⚠️ pendiente                        |

## Brecha mobile vs desktop

| Prioridad | Feature                                                                              | Trabajo                    |
| --------- | ------------------------------------------------------------------------------------ | -------------------------- |
| **P0**    | Validar en dispositivo físico (memoria, carga `file://`, timing); emulador ✅        | Manual, 1 sesión           |
| ✅        | Notas + resaltados: init real + drain de colas + vista de anotaciones en biblioteca  | `ReaderScreen` + pantallas |
| ✅        | Marcadores: init + drain + vista de marcadores (CRUD compartido con desktop)         | reader compartido + hosts  |
| ✅        | Biblioteca Inicio/Colección: búsqueda, filtros (estado/formato/idioma) y orden       | `LibraryScreen`            |
| ✅        | Notas: filtro por libro, orden por posición, resumen; marcadores filtrados por libro | `NotesScreen`              |
| ✅        | Importar varios archivos o una carpeta (SAF), progreso y aviso de ilegibles          | `App` + `mobile-bridge`    |
| ✅        | Settings de app (`SettingsScreen`) y feedback Fase 1 (cola local)                    | Pantallas nuevas           |
| **P3**    | Sync de feedback en mobile (Fase 2)                                                  | transporte + sync          |

## Arquitectura

```text
App.tsx (Expo)
  ├─ LibraryScreen (biblioteca + nav a anotaciones/marcadores)
  ├─ NotesScreen / BookmarksScreen (vistas de anotaciones)
  └─ ReaderScreen
        ↓ WebView + file://reader.html
        ↓ window.__initFromHost({ locale, preferences, fileDataB64, metadata,
        ↓                        notes, highlights, bookmarks })
        ↓ console.log sentinelas → onMessage
        ↓ poll drain de window.__pending* (injectJavaScript)
     bridge (expo-document-picker / expo-file-system)
        ↓
     LocalRepository (JSON sobre expo-file-system)
        ↓
     @clio-reader/library + @clio-reader/annotations
```

El bundle `apps/mobile/assets/reader.html` se genera con
`vite.reader.mobile.config.ts` (JS + CSS inline, worker de PDF como
`data:text/javascript;base64`). Está en `.gitignore`; hay que construirlo antes
de empaquetar:

```bash
pnpm build
pnpm --filter @clio-reader/mobile build:reader
```

## Contrato host ↔ reader

| Dirección     | Mecanismo                                                                                                              | Contenido                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| host → reader | `injectedJavaScriptBeforeContentLoaded`                                                                                | `window.__clioHostParams = { uri, format }` + shim de `console.log` |
| host → reader | `injectedJavaScript` (`onLoadEnd`)                                                                                     | `window.__initFromHost(data)`                                       |
| reader → host | sentinela `console.log`                                                                                                | `__clio_back__`, `__clio_rank__{"rank":n}`, `__clio_prefs__<JSON>`  |
| reader → host | colas `window.__pending*` (poll ~1 s)                                                                                  | notas, resaltados y marcadores a persistir                          |
| host → reader | `window.__updateNotes` / `__updateHighlights` / `__updateBookmarks`                                                    | re-push de estado tras drain                                        |
| host → reader | `window.__noteSaved` / `__noteError` / `__highlightSaved` / `__highlightError` / `__bookmarkSaved` / `__bookmarkError` | acks por ítem                                                       |

### Colas de anotaciones (reader → host)

```text
window.__pendingNotes:             { key, body, locator /*JSON string*/, selectedText? }[]
window.__pendingNoteUpdates:       { key, noteId, body }[]
window.__pendingNoteDelete:        string | null
window.__pendingHighlights:        { key, color, locator /*JSON string*/, selectedText? }[]
window.__pendingHighlightDeletes:  string[]
window.__pendingBookmarks:         { key, locator /*JSON string*/, label? }[]
window.__pendingBookmarkDeletes:   string[]
```

El host drena en orden (delete → create → update para notas; deletes → creates
para highlights y bookmarks), persiste con los _managed_ de
`@clio-reader/annotations`, limpia el ítem de la cola siempre (éxito o error),
emite el ack y re-empuja el estado con `__update*`. En desktop el drain vive en
`ReaderView.drainNotes()` (`executeJavaScript`); en mobile, en un efecto
equivalente de `ReaderScreen` (`injectJavaScript`).

- La uri del libro es local (`file://.../clio-reader/books/<id>-<name>`), copiada
  al almacenamiento de la app tras importar.
- Las sentinelas se interpretan con `interpretMessage` (`src/reader/host-messages.ts`).
- El reader no recibe query string; `uri`/`format` llegan por `__clioHostParams`.
- `resolveReaderHtmlUri` garantiza un path `.html` (el WebView resuelve el MIME
  por extensión) y copia el asset si Expo lo deja con otra extensión.

## Alcance y límites

Incluido:

- Importar (document picker), abrir, eliminar (borra el archivo copiado) y rank.
- Lectura EPUB/PDF/CBZ/MD vía adaptadores del desktop bundle.
- Progreso (locator + percent) y preferencias globales persistidas por el reader.
- Lifecycle: recarga de biblioteca/progreso al volver a primer plano.
- **Notas y resaltados**: init con datos reales, drain de colas al crear/editar/
  borrar, y vista de anotaciones en la biblioteca (listar, borrar, abrir en posición).
- **Marcadores**: CRUD de punta a punta (botón `#r-mark` del reader, colas,
  drain en ambos hosts, vista de marcadores en la biblioteca desktop y mobile).
- **Export/import de anotaciones Markdown** por libro: menú de pulsación larga
  sobre la tarjeta → `ExportAnnotationsModal` (espejo de `NotesExportDialog`);
  export escribe el `.md` en caché y lo comparte con `expo-sharing` (share sheet
  con archivo real), import usa el document picker (`readFileText`) y resuelve
  el libro destino con la misma lógica de fallback que desktop (meta → hash →
  seleccionado). Nota: `expo-sharing` añade un módulo nativo → requiere rebuild
  (`expo run:android`).
- **Gestos del lector**: swipe desde el borde izquierdo abre/cierra el drawer;
  back del sistema cierra en cascada (drawer → panel → lector → biblioteca).
- **Lectura continua EPUB/MD**: al scrollear se montan hasta 4 secciones
  contiguas (preload con margen 0.75 vh) y se descartan las fuera del viewport
  con compensación de scroll; PDF/CBZ mantienen su modelo de página.

Fuera del alcance actual (mobile):

- Preferencias por libro en UI (tampoco existe en desktop).
- Sync de feedback (hoy solo cola local `received`).

## Entorno Android (estado de la PC de desarrollo)

| Requisito                              | Estado                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------- |
| Node 22 + pnpm 12.16.1                 | ✅                                                                     |
| JDK 17                                 | ✅ OpenJDK 17.0.21                                                     |
| Android Studio + SDK (`~/Android/Sdk`) | ✅ platform-tools, emulator, system-images, build-tools                |
| KVM (`/dev/kvm`)                       | ✅ grupo `kvm`                                                         |
| `ANDROID_HOME` / `ANDROID_SDK_ROOT`    | ✅ en `~/.bashrc`                                                      |
| `adb` en PATH                          | ✅                                                                     |
| `cmdline-tools`                        | ✅ instalado por CLI                                                   |
| AVD (emulador)                         | ✅ `Medium_Phone_API_37.0` (API 37, 1080×2400, density 420, dpr 2.625) |

Notas de uso:

- `expo run:android` genera el development build (Expo Go no sirve: carga
  assets nativos); `apps/mobile/android/` es CNG (regenerado, en `.gitignore`).
  Si cambia `app.json`, rehacer el build con `pnpm --filter
@clio-reader/mobile android`.
- Kotlin fijado en `android/gradle.properties` + `app.json`
  (`android.kotlinVersion=1.9.24`) para compatibilidad del template.
- Tras cada `adb kill-server`/reinicio del emulador: `adb reverse tcp:8081
tcp:8081` (Metro) y, si hace falta, `svc power stayon true` +
  `settings put system screen_off_timeout 600000` para no perder la sesión.
- **Arrancar SIEMPRE con `-no-snapshot -no-snapshot-save`**: el quick-boot
  snapshot (`~/.android/avd/<avd>/snapshots/default_boot`) revirtió datos de la
  app a un estado de días atrás al reiniciar el emulador (se perdió una nota
  creada en la sesión anterior). `-no-snapshot` desactiva carga y guardado.
- WebView DevTools: `adb forward tcp:9222 localabstract:webview_devtools_remote_<PID>`;
  el target `webSocketDebuggerUrl` **cambia en cada reinicio** del webview —
  verificarlo en `http://localhost:9222/json/list` antes de scriptar.
- Guía completa: [`15-guia-android-testing-deploy.md`](./15-guia-android-testing-deploy.md).

## Plan de trabajo Etapa 3

- [x] Reporte de estado desktop/mobile en esta spec (brecha, entorno, alcance).
- [x] Setup entorno Android (variables, cmdline-tools, AVD) — ver §Entorno.
- [x] Marcadores compartidos: colas + `setupBookmark()` real en `reader-entry.ts`,
      descomentar `#r-mark`, drain e init en `ReaderView`, reactivar rail de
      `BookmarksView` en `LibraryView`.
- [x] Notas/resaltados mobile: init real + drain + `locale` en `ReaderScreen`.
- [x] UI mobile: `NotesScreen` (notas, resaltados y marcadores) + navegación
      por tabs en `App.tsx`/`LibraryScreen`.
- [x] `initialLocator` desde biblioteca → reader (abrir anotación en posición).
- [x] Tests: drain, mapeo de init, colas de marcadores (`apps/mobile/tests/drain.test.ts`).
- [x] Fix de carrera en `LocalRepository` (read-modify-write sin serializar
      perdía `saveNote` contra `saveProgress`) → `writeChain` + test de
      concurrencia (`packages/storage/tests/index.test.ts`).
- [x] Smoke en emulador: importar EPUB, progreso/reanudación, notas +
      resaltados end-to-end (drain → persistencia → `NotesScreen`).
- [x] Fix `__VITE_PRELOAD__ is not defined` al abrir PDF: el plugin
      `inlineEverything` (user, `enforce: 'post'`) inlinea y borra el chunk
      ANTES de que `vite:build-import-analysis` (que reemplaza ese marker)
      lo procese → el marker sobrevivía y rompía el `await import('pdfjs-dist')`.
      Fix: `modulePreload: false` + reemplazo `__VITE_PRELOAD__ → []` al inlinear
      (en single-file no hay deps externas que pre-cargar).
- [x] Fix `.hl-delete` invisible: el botón de borrar resaltado del drawer no
      tenía reglas CSS (solo existían para `.note-edit`/`.note-delete`) → ancho
      0 px e imposible de tocar en desktop y móvil. Fix en `reader.css`:
      añadir `.hl-delete` a los selectores de tamaño, hover y svg.
- [x] Fix `.note-delete` del drawer sin refresco: solo encolaba
      `__pendingNoteDelete` y la fila quedaba visible hasta reabrir el drawer.
      Fix en `reader-entry.ts`: `deleteNoteFromDrawer()` con borrado optimista
      local + toast (`reader.note.deleteQueued` EN/ES), al estilo de
      `deleteHighlightFromDrawer`.
- [x] i18n mobile EN/ES: dep `@clio-reader/i18n` + hook `useT`
      (`apps/mobile/src/i18n.ts`), traducción de Library/Notes/BookCard/Reader/App,
      toggle `ES/EN` en la vista de Ajustes (persiste en `userSettings.locale`),
      tabs
      compartidos `LibraryTabs`, fechas vía `formatDate`/`formatRelativeDate`, y
      fallbacks para Hermes (`Intl.RelativeTimeFormat`/`Intl.PluralRules` en
      `packages/i18n`, con tests). Locale del dispositivo como default y
      `getLocale()` en el init del reader.
- [x] Paletas mobile: datos y `buildPaletteCss` en `packages/themes`
      (`@clio-reader/themes` compartido con desktop), grid `PalettePicker`
      en la vista de Ajustes, persistencia en `UserSettings.paletteId`
      e inyección `window.__applyPalette` en el init de `ReaderScreen`.
      El chrome RN permanece oscuro (sin dark/light en la UI nativa).
- [x] Vista de Ajustes: icono ⚙ en el header de `LibraryScreen` →
      `SettingsScreen` (flecha ← de vuelta, secciones Tema con el grid de
      10 paletas e Idioma con el toggle `ES/EN` y el nombre natio del
      idioma); el header queda con título + icono `+` (importar, antes botón
      de texto) + ⚙. Keys nuevas `settings.title/back/languageName.*`.
- [x] Export/import anotaciones: largo-press en la tarjeta → menú
      (`BookActionsModal`: Añadir nota general · Exportar/Importar · Eliminar ·
      Cancelar; antes un `Alert`, que en Android solo admite 3 botones), `ExportAnnotationsModal`,
      `annotations-transfer.ts` (`buildAnnotationsMarkdown`,
      `shareAnnotationsMarkdown` con `expo-sharing`, `importAnnotationsMarkdown`
      con fallback de libro), bridge `readFileText` y dep `expo-sharing`.
- [x] Fix pan del visual viewport (3 quejas de UX): `overscroll-behavior: none`
      en `.r-scroll`/`.drawer-body` + `touch-action: none` en chrome del reader
      (ver §Riesgos validados; 12 gestos por CDP).
- [x] Gestos de drawer: swipe desde el borde izquierdo para abrir/cerrar el
      drawer del lector + back del sistema remapeado (cierra drawer → panel →
      lector → biblioteca); tests de frontera en `reader-gestures`.
- [x] Lectura continua EPUB/MD: contrato `getChapterContentAt` en `reader-core`,
      módulo puro `reader-continuous.ts` (ventana de max. 4 secciones, preload
      por scroll con margen 0.75 vh, trim solo en bordes con hard cap +2,
      compensación de scroll con reanclaje a 300 ms), adaptadores EPUB
      (`readChapterContent`) y MD, anclaje de anotaciones por sección
      (`anchorRoots`), blobs de imágenes acumulativos con reset al reinit.
- [x] Notas generales (`scope: 'book'`, atadas solo al libro): botón "Guardar
      como nota general" en el drawer (bundle compartido), `GeneralNoteModal`
      desde el menú de la tarjeta (toast "Nota general guardada." en Android),
      badge y edición en `NotesScreen`; el drain crea la nota con
      `createBookNoteManaged`.
- [x] Feedback Fase 1: `FeedbackPanel` RN, cola en `LocalRepository` (schema v4),
      entries en `SettingsScreen` y `loadError`.
- [ ] Sync de feedback en mobile (Fase 2).

## Riesgos validados en dispositivo

1. **Worker de PDF** ✅ — PDF renderiza en el WebView (`file://`): canvas
   presente, sin errores de worker. No hizo falta fake worker ni `baseUrl`.
   (El fallo real al abrir PDFs era el marker `__VITE_PRELOAD__`, ver plan.)

2. **Pan del visual viewport (3 quejas de UX)** ✅ — gestos táctiles no
   consumidos por un scroller (swipe horizontal sobre contenido/chrome, overscroll
   vertical al final del capítulo) hacían pan del `visualViewport`
   (`offsetLeft/Top ≠ 0`, `scale=1`) y quedaba pegado: la barra de progreso se
   iba con la página, el contenido quedaba en blanco y el drawer se recortaba a
   pocos píxeles. JS no puede resetearlo (`scrollTo`/`blur` no sirven); solo el
   remount del WebView lo limpia. Fix CSS en `reader.css` (validado por CDP con
   12 gestos): `overscroll-behavior: none` en `.r-scroll`/`.drawer-body`
   (corta la cadena al llegar a bounds) + `touch-action: none` en las zonas
   chrome (`.r-bar`, `.r-foot`, `.drawer-head`, `.drawer-scrim`, `.sel-widget`,
   `.toast`). No usar `touch-action` en `.drawer` (anularía el scroll de
   `.drawer-body` por intersección de ancestros).

## Riesgos pendientes de validar en dispositivo

1. **Memoria**: `fileDataB64` + `JSON.stringify` duplican el tamaño del archivo;
   un PDF grande puede acercarse al límite de memoria de Android.
2. **Timing** de `injectedJavaScriptBeforeContentLoaded` frente a la ejecución
   del módulo `type="module"`.
3. Carga de `file://` con `allowFileAccess` en Android 10+.

## Checklist de pruebas (emulador)

- [x] La app abre sin crash en emulador API 35+ (AVD `Medium_Phone_API_37.0`).
- [x] Importar EPUB, PDF, CBZ y MD; abrir cada uno (EPUB lectura + progreso;
      PDF canvas Page 1/1; CBZ imágenes Page 1/3; MD h1/listas renderizados).
- [x] Progreso se guarda y reanuda tras cerrar/reenfocar (force-stop → reabrir
      restaura capítulo y percent; percent en dominio 0–1, UI ×100).
- [x] Nota: crear (drain) → `NotesScreen` muestra cita + body → editar desde el
      drawer del reader (body actualizado, mismo id) → borrar desde `NotesScreen`
      (Alert) y desde el drawer (`__pendingNoteDelete`) → force-stop → persiste.
- [x] Resaltado: crear → persiste → borrar desde `NotesScreen` (Alert).
- [x] Bookmark: crear con `#r-mark` (toast "Bookmark added") → pestaña
      Marcadores → borrar con confirmación → persiste force-stop.
- [x] Vista de anotaciones: listar ✅, borrar ✅, abrir libro en la posición
      exacta ✅ (locator de la página == locator de la nota).
- [x] Eliminar libro → anotaciones, marcadores y progreso en cascada ✅ (ahora
      en 2 pasos: largo-press → menú → confirmar).
- [x] Export/import de anotaciones: largo-press → menú → Export MD abre el share
      sheet con `Alice's-Adventures-in-Wonderland-anotaciones.md` → cancelar
      cierra limpio; Import MD → picker (`anotaciones-test.md`) → aviso
      "Importada 1 anotación en este libro." → nota visible en `NotesScreen` y
      persistida en state → eliminar libro la borra en cascada.
- [x] Vista de Ajustes: ⚙ abre `SettingsScreen` (grid Tema + Idioma), cambiar
      paleta y `ES↔EN` refleja al instante y persiste tras force-stop; `+` en el
      header abre el document picker; ← vuelve a la biblioteca.
- [x] Editar/borrar nota en desktop (CDP sobre Electron: crear anclado a
      selección real → editar → borrar; ver fix del borrado en el plan).
- [x] 6 colores de resaltado (los 6 del palette creados por el flujo real:
      toque largo → widget → color) y borrado desde el drawer (`.hl-delete`;
      requería el fix de CSS, ver plan).
- [x] Gestos drawer: swipe desde borde izquierdo abre/cierra el drawer; back
      del sistema cierra en cascada drawer → panel → lector → biblioteca.
- [x] Lectura continua EPUB (G1–G10 por CDP): frontera de capítulo sin salto,
      append + trim con compensación de scroll, prepend al retroceder, salto a
      capítulo reconstruye la ventana, selección → resaltado y jump-to-highlight
      reubican la anotación en la sección raíz, sin errores JS, progreso
      persiste y reanuda.
- [x] Lectura continua MD: ventana inicial `[Sección 1..4]`, cruce de frontera
      actualiza la activa, append al final solta la 1 y añade la 5 (`[2..5]`),
      prepend al volver restaura `[1..4]`, `scrollTop=0` estable; sin errores JS.
- [x] Notas generales: crear desde el drawer y desde el menú de la tarjeta,
      visibles en cualquier capítulo bajo "Notas generales", editar (drawer y
      `NotesScreen`), borrar (drawer y `NotesScreen`), persistencia con
      `scope: 'book'` y locator de inicio, export con sección "Notas generales"
      y reimport que la restaura como general.
- [x] Regresión PDF: abre, renderiza canvas `Clio PDF Test Page`,
      `Pág. 1/1 · 0%`. Regresión CBZ: imagen renderizada, `Pág. 1/3` →
      `Siguiente` → `Pág. 2/3 · 33%`; sin errores JS en logcat.

## Comandos

```bash
pnpm build                                            # dist de packages/*
pnpm --filter @clio-reader/mobile build:reader        # genera assets/reader.html
pnpm --filter @clio-reader/mobile start               # Metro
pnpm --filter @clio-reader/mobile android             # Metro + dispositivo/emulador
pnpm --filter @clio-reader/mobile exec expo run:android  # development build

# Emulador sin snapshot (evita revert silencioso de datos al arrancar):
emulator -avd Medium_Phone_API_37.0 -no-snapshot -no-snapshot-save
```
