# 22 — Landing (`site/`)

## Qué es

La web de descargas, <https://jhosnodev.github.io/clio_reader/>. Una página estática por idioma, con
el paisaje «Alba» de fondo y el contenido en un cuadro con el claro de Códice (`#f4efe4`).

| URL    | Idioma                                         |
| ------ | ---------------------------------------------- |
| `/`    | Inglés, y la versión por defecto (`x-default`) |
| `/es/` | Español                                        |

## Cómo se genera

```bash
node site/build.mjs            # lee GitHub Releases
node site/build.mjs --sample   # datos de ejemplo, sin red
```

El resultado queda en `site/dist` (fuera de git). Para verlo hace falta un servidor local, por
ejemplo `npx serve site/dist`. No hay dependencias: solo Node 22.18 o superior.

| Archivo                 | Qué hace                                                     |
| ----------------------- | ------------------------------------------------------------ |
| `site/src/content.mjs`  | Todos los textos, en los dos idiomas                         |
| `site/src/template.mjs` | El HTML, los metadatos y el sitemap                          |
| `site/src/releases.mjs` | Lee y ordena las versiones de GitHub                         |
| `site/src/styles.css`   | Estilos                                                      |
| `site/src/main.js`      | Mejoras opcionales: copiar, marcar tu sistema, frase, idioma |

Las portadas y las fuentes Jacquard, Jersey y Digicode se copian de
`apps/desktop/src/assets/codex`; los iconos salen de `packages/icons`.

## Despliegue

`pages.yml` genera y publica la web con cada cambio en `site/`, y otra vez cuando termina el
workflow `release`. Si GitHub no responde o no hay versiones con archivos, el build falla y se
queda publicada la web anterior.

## Novedades

De las notas de la última release se muestran solo los `feat` y los `fix`, sin el prefijo del commit.
Si las notas no tienen ese formato, se muestran enteras. El asunto de cada commit es, por tanto,
texto público.

## SEO y GEO

- **Todo el contenido está en el HTML.** Sin JavaScript se leen la versión, las notas y los enlaces.
- **El `h1` describe la app.** «Buenos días» es decorativo y va en un párrafo.
- **Las preguntas** responden solas, sin depender de otra sección, para que se puedan citar.
- Cada idioma lleva título, descripción, `canonical`, `hreflang`, Open Graph y datos
  `SoftwareApplication`. La versión de esos datos sale de la última release.
- **Idioma:** en la primera visita a `/` con el navegador en español se abre `/es/`. El botón
  guarda la elección y a partir de ahí se respeta.
- **`robots.txt` no va aquí:** la web vive en una subcarpeta y los buscadores solo leen el de la raíz
  del dominio. El sitemap se envía a mano en Search Console.

## Imágenes

El cielo mide 2560 px de ancho y el agua se repite cada 640 px hacia abajo. Las imágenes para
compartir (`og-es.png`, `og-en.png`) son capturas del hero a 1200 × 630.
