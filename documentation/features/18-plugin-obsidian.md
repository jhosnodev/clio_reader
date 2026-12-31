# F-010: Plugin de Obsidian

| Campo                             | Valor                               |
| --------------------------------- | ----------------------------------- |
| **Nombre**                        | Plugin de Obsidian para Clio Reader |
| **Fecha de creación**             | 10 de noviembre de 2026             |
| **Fecha de última actualización** | 30 de diciembre de 2026             |
| **Estado**                        | MVP implementado, sin publicar      |
| **Versión del documento**         | 1.1.0                               |

> Etapa 2 del roadmap de Clio Reader ([`../00-vision-roadmap.md`](../00-vision-roadmap.md)).

## Objetivo

Conectar Clio Reader con una comunidad que ya valora la gestión del conocimiento:
llevar notas y resaltados de lectura al vault de Obsidian, respetando su modelo
de zettelkasten y sin obligar al usuario a cambiar sus hábitos.

**Criterio de salida:** un usuario de Obsidian puede incorporar Clio a su flujo
de trabajo sin perder autonomía ni modificar sus hábitos fundamentales.

## Alcance MVP

| Capacidad                                         | Prioridad |
| ------------------------------------------------- | --------- |
| Plugin mínimo instalable en Obsidian (Desktop)    | Alta      |
| Importar notas y resaltados de Clio al vault      | Alta      |
| Deep links entre Clio ↔ Obsidian                  | Alta      |
| Preservar IDs y metadatos (estabilidad de enlace) | Alta      |
| Detección de conflictos (duplicados/editados)     | Alta      |
| Documentación pública y repositorio abierto       | Media     |

## Principios

- **Autonomía del usuario:** el vault es del usuario; Clio solo añade o actualiza
  entradas sin reescribir su organización.
- **Regla de oro:** abrir una nota de Clio en Obsidian y volver debe ser un flujo
  natural, no un exportador manual.
- **IDs estables:** cada anotación exportada conserva su `id` y `bookId` para
  que los deep links sigan funcionando tras reimportar.
- **Formatos abiertos:** los notas llegan como Markdown legible; el metadato
  mínimo vive en frontmatter o enlazado, sin base de datos propia del plugin.
- **Conflictos transparentes:** ante una nota editada en ambos lados, el plugin
  detecta el conflicto y propone resolución; nunca sobrescribe en silencio.

## Dependencias

| Dependencia                              | Por qué                                     |
| ---------------------------------------- | ------------------------------------------- |
| F-001 (paquete exportable JSON/Markdown) | Origen canónico de anotaciones y metadata   |
| F-005 (Markdown) ✅                      | Formato legible y reimportable de notas     |
| Deep links de desktop                    | Navegación Clio ↔ Obsidian                  |
| IDs estables de anotaciones              | Que los enlaces no se rompan entre sesiones |

## Fuera de alcance

- Sincronización bidireccional automática (ver F-002, horizonte).
- IA sobre las notas (F-011, horizonte).
- Publicación en el directorio oficial de plugins antes de validar el MVP con
  usuarios reales.

## Criterios de aceptación (MVP)

1. Con el plugin instalado, una nota creada en Clio aparece como Markdown
   legible en el vault con su metadata intacta.
2. Un deep link desde el vault abre el libro en Clio en la posición de la
   anotación, y un deep link desde Clio abre la nota en Obsidian.
3. Editar la nota en Obsidian y reimportar no duplica entradas ni pierde el ID.
4. Un mismo conflicto detectado se resuelve con decisión explícita del usuario.
5. El flujo completo funciona sin red.

## Diseño del MVP

```text
Clio ──escribe──> carpeta de exportación ──lee──> plugin ──> una nota por libro
Vault ── clio://open?book=…&annotation=… ──> Clio
Clio ── obsidian://clio?book=…&annotation=…[&vault=…] ──> plugin
```

| Decisión               | Detalle                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| Origen de los datos    | Clio mantiene un Markdown F-008 (`version: 1`) por libro en una carpeta elegida por el usuario     |
| Estructura en el vault | Una nota por libro, reconocida por `clio-book-id`; cada anotación acaba en `^clio-<id>`            |
| Base de comparación    | El JSON de la última versión importada vive al final de la nota, en comentarios `clio:*`           |
| Borradas en Obsidian   | `clio:index` recuerda los IDs importados para no volver a crearlas                                 |
| Ediciones en Obsidian  | Se conservan allí; no vuelven a Clio                                                               |
| Seguridad              | Los enlaces solo llevan IDs. Un libro no puede lanzar `obsidian://`: hay un canal propio para ello |

En Clio: `apps/desktop/electron/annotations-exporter.ts`, `packages/annotations/src/deep-link.ts`
y `apps/desktop/src/clio-link.ts`.

### Límites conocidos

- La identidad del libro es `bookId`: eliminar y reimportar un libro en Clio crea otra nota.
- En Linux, `clio://` lo registra el `.deb`; un AppImage debe integrarse en el sistema.
