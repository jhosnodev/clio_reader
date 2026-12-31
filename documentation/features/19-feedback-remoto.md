# Feedback remoto y reporte de errores

**Estado:** Worker desplegado (`https://clio-feedback.jhosno-dev.workers.dev/feedback`) · desktop envía en desarrollo · falta CI y mobile
**Relacionado:** [`16-clio-feedback-core.md`](16-clio-feedback-core.md) (spec de producto y fases)
**Alcance:** Desktop (Electron), Mobile (Expo/Android) y `apps/worker` (Cloudflare Worker + D1)

Esta guía explica cómo pasar del feedback **local** (que ya funciona en ambas
plataformas) al feedback **remoto**, y propone cómo sumar el **reporte de
errores**. Sigue los defaults aprobados en la spec 16 §0.1: Worker + D1,
installation ID aleatorio, retención de 180 días, sin adjuntos en v1.

## 1. Estado actual (30-12-2026)

| Pieza                         | Desktop                                                                        | Mobile                            |
| ----------------------------- | ------------------------------------------------------------------------------ | --------------------------------- |
| Panel de feedback (UI + i18n) | ✅ Rail de biblioteca + `LoadErrorState`                                       | ✅ `SettingsScreen` + `loadError` |
| Cola local                    | ✅ SQLite (`feedback`)                                                         | ✅ `LocalRepository` (schema v4)  |
| Installation ID               | ✅ `crypto.randomUUID()` en `localStorage`                                     | ✅ en `KeyValueStore`             |
| Sync al servidor              | ✅ Verificado E2E en dev (`.env.local`); ⚠️ falta la variable en CI            | ❌ No existe                      |
| Reporte de errores remoto     | ❌                                                                             | ❌                                |
| Worker `POST /feedback`       | ✅ Desplegado en `clio-feedback.jhosno-dev.workers.dev` con D1 `clio-feedback` |                                   |

Desktop en desarrollo envía y marca `sent`. Los builds de release y mobile todavía dejan el
feedback en `received` hasta completar los pasos 2 (CI) y 3.

> **Bug corregido al verificar (30-12-2026):** `HttpFeedbackTransport` llamaba a `fetch`
> como método propio (`this.fetchImpl(...)`); en navegador/Electron eso falla con
> "Illegal invocation", se trataba como error reintentable y nada salía. Ahora envuelve el
> `fetch` global; test de regresión en `packages/feedback/tests/transport.test.ts`.

## 2. Cómo viaja un feedback

```text
FeedbackPanel ──► FeedbackService.submit ──► cola local (status: received)
                                                   │
                         FeedbackSyncService.syncOnce (backoff + jitter)
                                                   │  HttpFeedbackTransport
                                                   ▼  POST JSON (FeedbackWireSubmission)
                                    apps/worker ──► D1 tabla feedback
                                                   │
                 201 received / 200 duplicate ──► local: sent
                 4xx permanente / 8 intentos   ──► local: closed
                 5xx / 429 / red               ──► se reintenta
```

| Pieza                 | Archivo                                                             |
| --------------------- | ------------------------------------------------------------------- |
| Contrato y validación | `packages/domain/src/index.ts` (`Feedback*`, `createFeedback`)      |
| Servicio y contexto   | `packages/feedback/src/feedback-service.ts`, `context-collector.ts` |
| Transporte HTTP       | `packages/feedback/src/transport.ts`                                |
| Sync con backoff      | `packages/feedback/src/sync.ts`                                     |
| Disparo en desktop    | `apps/desktop/src/feedback/sync.ts`                                 |
| Servicio en mobile    | `apps/mobile/src/feedback/service.ts`                               |
| Worker                | `apps/worker/src/handler.ts`, `validate.ts`, `store.ts`             |
| Esquema D1            | `apps/worker/schema.sql`                                            |

## 3. Bloqueantes detectados antes de desplegar

| #     | Problema                                                                                                                                                                                                                                                               | Impacto                                                                                              | Arreglo                                                                                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1 ✅ | **CORS**: el Worker solo añade cabeceras CORS si recibe `corsOrigin`, pero `createHandlerDepsFromEnv` nunca lo fija. El cliente envía `content-type: application/json`, que dispara un preflight `OPTIONS`; sin `access-control-allow-origin` el navegador lo rechaza. | Desktop (renderer `file://` y `localhost:5173`) no puede enviar. Mobile (RN `fetch`) no aplica CORS. | Resuelto: `FEEDBACK_CORS_ORIGIN = "*"` en `wrangler.toml` (`[vars]`), leído por `createHandlerDepsFromEnv`. Para `file://` el origen es `null`, por eso `*` (no hay cookies ni credenciales). |
| B2    | **Rate limit en memoria**: `InMemoryRateLimiter` vive por isolate; Cloudflare crea y recicla isolates.                                                                                                                                                                 | El límite 10/10 min es orientativo, no garantizado.                                                  | Aceptable para v1. Si hay abuso: contar en D1 por `installation_id` + `received_at` (el índice ya existe) o usar Rate Limiting de Cloudflare.                                                 |
| B3    | **Retención 180 días** no implementada en el Worker.                                                                                                                                                                                                                   | Los datos crecen sin purga.                                                                          | Cron Trigger diario: `DELETE FROM feedback WHERE received_at < unixepoch() - 180*86400`.                                                                                                      |

B1 ya está resuelto; B2 y B3 pueden ir después del primer despliegue.

## 4. Paso 1 — Desplegar el Worker y D1

Requiere una cuenta de Cloudflare. Los comandos usan el `wrangler` del paquete.

```bash
pnpm install
pnpm --filter @clio-reader/worker exec wrangler login

# 1. Crear la base y copiar el database_id que imprime
pnpm --filter @clio-reader/worker exec wrangler d1 create clio-feedback

# 2. Pegar el id en apps/worker/wrangler.toml (database_id = "...")

# 3. Aplicar el esquema en remoto
pnpm --filter @clio-reader/worker exec wrangler d1 execute clio-feedback \
  --remote --file=schema.sql

# 4. Desplegar
pnpm --filter @clio-reader/worker deploy
```

`wrangler deploy` imprime la URL pública (p. ej. `https://clio-feedback.<cuenta>.workers.dev`).
El endpoint es esa URL + `/feedback`.

**Prueba de humo** (el `id` debe ser único; repetirlo devuelve `200 duplicate`):

```bash
curl -i -X POST "https://clio-feedback.<cuenta>.workers.dev/feedback" \
  -H 'content-type: application/json' \
  --data '{"id":"smoke-001","reaction":"positive","message":"prueba",
           "context":{"appVersion":"0.0.0","platform":"linux"},
           "createdAt":"2026-12-30T00:00:00.000Z",
           "diagnosticsConsent":false,"followUpConsent":false}'
# Esperado: 201 {"id":"smoke-001","status":"received"}

pnpm --filter @clio-reader/worker exec wrangler d1 execute clio-feedback \
  --remote --command "SELECT id, reaction, platform, received_at FROM feedback"
```

Para desarrollo local: `pnpm --filter @clio-reader/worker dev` (D1 local con
`wrangler d1 execute clio-feedback --local --file=schema.sql`).

## 5. Paso 2 — Activar el envío en desktop

El sync ya está conectado (`scheduleInitialSync` en `App.tsx`, `triggerFeedbackSync`
tras enviar desde `FeedbackPanel`). Solo necesita el endpoint **en tiempo de build**
(Vite lo incrusta).

**Local:**

```bash
# apps/desktop/.env.local (no se commitea)
VITE_FEEDBACK_API_URL=https://clio-feedback.<cuenta>.workers.dev/feedback
```

**Release (CI):** crear la variable de repositorio `FEEDBACK_API_URL`
(Settings → Secrets and variables → Actions → Variables; no es secreta) y pasarla
en los pasos de build de `.github/workflows/release.yml` y `build-checks.yml`:

```yaml
- name: Build Linux packages
  env:
    VITE_FEEDBACK_API_URL: ${{ vars.FEEDBACK_API_URL }}
  run: pnpm --filter @clio-reader/desktop build:linux
```

Lo mismo en `build:win`. Sin la variable, el build sigue funcionando y el
feedback se queda en la cola local.

## 6. Paso 3 — Implementar el envío en mobile

Trabajo de código pendiente (Fase 2 mobile). Reutiliza `packages/feedback` sin
duplicar lógica.

1. **Endpoint**: `EXPO_PUBLIC_FEEDBACK_API_URL` (Expo incrusta las variables
   `EXPO_PUBLIC_*` en el bundle). Leerlo en un módulo
   `apps/mobile/src/feedback/sync.ts`, espejo de `apps/desktop/src/feedback/sync.ts`.
2. **Servicio**: `new FeedbackSyncService(repository, new HttpFeedbackTransport({ endpoint }))`.
   `LocalRepository` ya implementa `listFeedback`/`updateFeedbackStatus`.
3. **Disparadores**: al arrancar (tras `initFeedbackService`), después de
   `handleSend` en `FeedbackPanel` y al volver a primer plano (`AppState` → `active`).
4. **Sin CORS**: el `fetch` de React Native no aplica la política de origen.
5. **IDs**: mobile genera IDs `Date.now().toString(36) + random` (no UUID). El Worker
   acepta cualquier string ≤ 64, así que es válido; opcionalmente unificar a UUID.
6. **Tests**: `apps/mobile/tests/feedback-sync.test.ts` con `InMemoryKeyValueStore` +
   transporte falso (aceptado, duplicado, 5xx, sin endpoint → no-op).
7. **EAS/CI**: definir la variable en el perfil de build cuando exista CI de APK.

## 7. Paso 4 — Reporte de errores (propuesta)

Hoy no se captura ningún error de forma remota: solo hay `console.error` en
`reader-entry.ts` (`error` / `unhandledrejection`). La propuesta respeta la
spec 16 §4: **nada se envía sin acción del usuario** y sin datos personales.

### 7.1 Nivel 1 — Errores dentro del feedback (recomendado primero)

Cuando el usuario pulsa "Reportar problema" en `LoadErrorState` (desktop) o en
`loadError` (mobile), adjuntar al feedback:

| Campo nuevo   | Contenido                                                               | Límite    |
| ------------- | ----------------------------------------------------------------------- | --------- |
| `errorCode`   | Nombre de la clase (`UnreadableBookError`, …)                           | 64 chars  |
| `errorDetail` | Mensaje **sin rutas** (redactar `/home/...`, `C:\Users\...`, `file://`) | 500 chars |

Cambios: dominio (`Feedback` + validación), `toWireSubmission`, `validate.ts`,
`schema.sql` (`ALTER TABLE feedback ADD COLUMN error_code TEXT` / `error_detail TEXT`),
cola local (SQLite: columna nueva; JSON: campo opcional) y aviso de privacidad en
el panel (i18n `feedback.*`). Prefijar `category: 'bug'` y `area`.

### 7.2 Nivel 2 — Errores no controlados (opt-in)

- Capturar `window.onerror` / `unhandledrejection` (renderer y reader),
  `process.on('uncaughtException')` (main de Electron) y `ErrorUtils` (RN).
- Guardarlos en la cola local como feedback `category: 'bug'`, `eventName: 'crash'`,
  **sin mensaje del usuario** y solo si `diagnosticsConsent` es `true`.
- Requiere un toggle de consentimiento en Ajustes (hoy no existe en UI v1) y
  deduplicar por `errorCode` + versión para no saturar el rate limit.
- Alternativa: Sentry u otro SaaS. Descartado por ahora: añade un tercero con
  datos de uso y contradice el default de privacidad de la spec 16.

## 8. Checklist de verificación

| Paso                                           | Plataforma | Resultado esperado                                |
| ---------------------------------------------- | ---------- | ------------------------------------------------- |
| `curl` de humo al Worker                       | —          | `201`, fila en D1                                 |
| Repetir el mismo `id`                          | —          | `200 duplicate`, sin fila nueva                   |
| `OPTIONS /feedback` con `Origin: null`         | —          | `204` con `access-control-allow-origin` (tras B1) |
| Enviar feedback con red                        | Desktop    | Local pasa a `sent` en ≤ 2 s                      |
| Enviar sin red, reconectar y reabrir la app    | Desktop    | Queda `received`, luego `sent`                    |
| 11 envíos en 10 min desde la misma instalación | Desktop    | `429`, se reintenta más tarde                     |
| Build sin `VITE_FEEDBACK_API_URL`              | Desktop    | Sin peticiones; cola local intacta                |
| Enviar feedback (tras Paso 3)                  | Mobile     | Local pasa a `sent`                               |
| `pnpm validate`                                | —          | Verde                                             |

Consultar la cola local: desktop `sqlite3 ~/.config/clio-reader/clio-reader/clio.db
"SELECT id,status FROM feedback"`; mobile `adb exec-out run-as com.clio_reader.mobile
cat files/clio-reader/clio-reader.state.json` (campo `feedback`).

## 9. Orden recomendado

1. ~~B1 (CORS en el Worker)~~ ✅
2. ~~Paso 1: desplegar Worker + D1 y prueba de humo~~ ✅
3. Paso 2: `VITE_FEEDBACK_API_URL` — local ✅, falta CI (`vars.FEEDBACK_API_URL`).
4. Paso 3: sync en mobile.
5. B3 (retención) y Nivel 1 de errores.
6. Nivel 2 de errores solo si el feedback manual no basta.
