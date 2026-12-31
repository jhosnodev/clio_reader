# Setup en Windows — App de escritorio

Guía paso a paso para configurar el entorno de desarrollo en Windows y ejecutar la app de Clio Reader.

## Compatibilidad con Windows

El build de escritorio usa **Electron 28.3.3** y se empaqueta para `win32-x64`.

| Aspecto                            | Soporte                                            |
| ---------------------------------- | -------------------------------------------------- |
| Windows 11 (todas las versiones)   | ✅                                                 |
| Windows 10 (x64, 1607 en adelante) | ✅                                                 |
| Windows 7 / 8 / 8.1                | ❌ — Electron 28 / Chromium 120 ya no los soportan |
| Windows 32-bit (x86)               | ❌ — solo se compila `x64`                         |
| Windows 11 ARM64 (Snapdragon)      | ⚠️ corre por emulación x64, no nativo              |

El binario nativo de `better-sqlite3` también está compilado para `win32-x64`,
válido en Windows 10 y Windows 11 sin diferencia.

## 1. Instalar Node.js

1. Descarga Node.js 22+ desde [nodejs.org](https://nodejs.org/)
2. Ejecuta el instalador (usa las opciones por defecto)
3. Verifica la instalación:

```bash
node --version   # Debe mostrar v22.x.x o superior
npm --version
```

## 2. Instalar pnpm

```bash
npm install -g pnpm@12.16.1
```

Verifica:

```bash
pnpm --version   # Debe mostrar 12.16.1
```

## 3. Instalar Git

1. Descarga Git desde [git-scm.com](https://git-scm.com/)
2. Usa las opciones por defecto del instalador
3. Verifica:

```bash
git --version
```

## 4. Clonar e instalar el proyecto

```bash
# Clonar
git clone <url-del-repo>
cd echo_reader

# Instalar todas las dependencias del monorepo
pnpm install
```

> **Nota:** El monorepo usa workspaces. `pnpm install` instala dependencias de todos los paquetes (`packages/*`) y las apps (`apps/*`).

## 5. Ejecutar la app en desarrollo

```bash
pnpm --filter @clio-reader/desktop dev
```

Esto:

1. Compila los paquetes del dominio (`packages/*`)
2. Inicia el servidor de Vite con hot-reload
3. Abre la ventana de Electron

La app se recarga automáticamente al guardar cambios.

## 6. Ejecutar tests

```bash
# Todos los tests del monorepo (los tests del desktop están en apps/desktop/tests/)
pnpm test

# Validación completa (recomendado antes de un PR; también la ejecuta el CI)
pnpm validate
```

## 7. Build para Windows

### Instalador NSIS (.exe)

```bash
pnpm --filter @clio-reader/desktop build:win
```

Genera un instalador en `apps/desktop/release/Clio Reader Setup 0.1.0.exe`.

### Versión portable (sin instalar)

```bash
pnpm --filter @clio-reader/desktop build:win:portable
```

Genera una carpeta `win-unpacked/` con el ejecutable portátil.

### Abrir un build existente

Si ya generaste un build (o descargaste un artefacto del CI), ábrelo con:

```bash
start "apps/desktop/release/Clio Reader Setup 0.1.0.exe"
```

> La carpeta `release/` está en `.gitignore`: los builds no se commitean. En CI, `release.yml` sube el `.exe` como artefacto `clio-reader-windows` y lo publica en el GitHub Release.

## Troubleshooting

### Error: "Electron failed to install correctly"

Este es el error más común. Ocurre porque pnpm 10+ bloquea los scripts de instalación de dependencias por defecto (medida de seguridad).

**Solución:** Verifica que `pnpm-workspace.yaml` tenga esta configuración:

```yaml
packages:
  - 'apps/*'
  - 'packages/*'

allowBuilds:
  better-sqlite3: true
  electron: true
  esbuild: true
```

Luego reinstala:

```bash
pnpm install --force
```

### Error: "pnpm: command not found"

Asegúrate de que pnpm está en tu PATH:

```bash
npm install -g pnpm@12.16.1
```

Si persiste, reinicia la terminal o el sistema.

### Error: "Node.js version incompatible"

El proyecto requiere Node.js 22+. Verifica tu versión:

```bash
node --version
```

Si necesitas cambiar de versión, usa [nvm-windows](https://github.com/coreybutler/nvm-windows):

```bash
nvm install 22
nvm use 22
```

### Error de TypeScript durante el build

Ejecuta el typecheck para ver el error específico:

```bash
pnpm --filter @clio-reader/desktop check
```

Corrige los errores de tipos y vuelve a intentar.

### La app no abre / pantalla negra

1. Verifica que no haya otro proceso de Electron usando el mismo puerto
2. Revisa la consola de errores en la terminal donde ejecutaste `pnpm dev`
3. Intenta limpiar y reconstruir:

```bash
pnpm --filter @clio-reader/desktop build
pnpm --filter @clio-reader/desktop dev
```

### Error en tests: "Cannot find module"

Asegúrate de que los paquetes del dominio están compilados:

```bash
pnpm build
pnpm test
```

### El build de Windows falla

electron-builder necesita herramientas de Windows. Asegúrate de tener:

- Windows 10/11 actualizado
- Espacio en disco suficiente (~2GB para el build)
- Sin antivirus bloqueando la compilación

### El .exe no abre / hace clic y no ocurre nada

Causas posibles, en orden de frecuencia:

1. **ABI de `better-sqlite3` incorrecto** (la más común en builds de CI): el
   binario nativo está compilado para Node 22 (`NODE_MODULE_VERSION 127`) en
   vez de para Electron 28 (`119`). El proceso principal falla al cargar
   SQLite y muere antes de mostrar la ventana. Diagnóstico completo y arreglo
   en [Módulos nativos y ABI de Electron](./windows-native-abi.md).
2. **Binario de la plataforma equivocada**: el instalador se compiló desde
   Linux con el binario nativo ELF de `better-sqlite3`.

Soluciones:

1. Compila en Windows con `pnpm --filter @clio-reader/desktop build:win`, o
2. Descarga el instalador del GitHub Release generado por `release.yml`, o
3. En Linux, ejecuta `pnpm --filter @clio-reader/desktop build:win`: prepara
   los binarios `win32` y genera un zip portable (el instalador NSIS requiere
   `wine`).

Verifica cualquier build con:

```bash
pnpm --filter @clio-reader/desktop exec node scripts/verify-win-build.mjs
```

La verificación comprueba la plataforma **y** el ABI de Electron de cada
módulo nativo, y falla si alguno no coincide.

También revisa el tamaño del `.exe` del instalador: si pesa menos de ~20 MB,
no contiene la app (build interrumpido). Un build completo es de decenas de MB.

## Estructura del proyecto

```
echo_reader/
├── apps/
│   ├── desktop/          ← App de Electron (Windows/Linux)
│   │   ├── electron/     ← Proceso principal de Electron
│   │   ├── src/          ← React UI + bridges de plataforma
│   │   ├── release/      ← Builds compilados (.exe, AppImage, .deb; gitignored)
│   │   └── package.json
│   └── mobile/           ← App Expo (Android/iOS)
├── packages/             ← Paquetes compartidos (domain, readers, storage, etc.)
├── documentation/        ← Documentación del proyecto
│   └── development/      ← Esta carpeta (guías de desarrollo)
└── skills/               ← Skills reutilizables del proyecto
```

## Comandos rápidos

| Acción                 | Comando                                                 |
| ---------------------- | ------------------------------------------------------- |
| Instalar dependencias  | `pnpm install`                                          |
| Ejecutar en desarrollo | `pnpm --filter @clio-reader/desktop dev`                |
| Build Windows          | `pnpm --filter @clio-reader/desktop build:win`          |
| Build portable         | `pnpm --filter @clio-reader/desktop build:win:portable` |
| Tests                  | `pnpm test`                                             |
| Validación completa    | `pnpm validate`                                         |
| Typecheck              | `pnpm check`                                            |
| Lint                   | `pnpm lint`                                             |
| Formatear código       | `pnpm format`                                           |
