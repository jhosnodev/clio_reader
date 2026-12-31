# 10 - Release del MVP (Windows y Linux)

## Overview

Configured `electron-builder` for Windows and Linux builds with placeholder icons. The desktop app can be packaged as a Windows installer/portable executable or as Linux AppImage/deb, y los workflows de GitHub Actions publican los artefactos.

## Configuration

### electron-builder.yml

Located at `apps/desktop/electron-builder.yml`:

- **appId**: `com.clio-reader.desktop`
- **productName**: `Clio Reader`
- **Output directory**: `release/`
- **Build resources**: `resources/` (icons, license, etc.)
- **Windows target**: NSIS installer (x64)
- **Linux targets**: AppImage + deb (`category: Office`)
- **NSIS options**: Non-one-click, custom install directory, preserves user data on uninstall

### Build Scripts

Todos con `--filter @clio-reader/desktop` desde la raíz:

| Script                 | Description                                                                       |
| ---------------------- | --------------------------------------------------------------------------------- |
| `build`                | TypeScript compile + Vite build (no packaging)                                    |
| `build:win`            | Windows package (NSIS en Windows; en Linux prepara binarios win32 y zip portable) |
| `build:win:nsis`       | Instalador NSIS explícito (requiere Windows o wine)                               |
| `build:win:portable`   | Portable Windows executable (no install)                                          |
| `build:linux`          | AppImage + .deb (con `verify-linux-build.mjs`)                                    |
| `build:linux:appimage` | Solo AppImage                                                                     |
| `generate-icons`       | Regenerate placeholder icons                                                      |

## Placeholder Icons

Icons are generated via `scripts/generate-icons.js`:

- **256x256 PNG** with "ER" text on blue background
- **ICO file** embedding the PNG for Windows
- Located in `apps/desktop/resources/`

### Replacing with Real Icons

Replace `resources/icon.png` and `resources/icon.ico` with production artwork. Recommended:

- **ICO**: 256x256 with 16, 32, 48, 64, 128, 256px variants
- **PNG**: 512x512 or 1024x1024 for high-DPI displays

## Build Instructions

### Prerequisites

- Node.js 22+
- pnpm 12.16.1
- Electron dependencies installed

### Building

```bash
# Desde la raíz del monorepo

# Development build (no packaging)
pnpm --filter @clio-reader/desktop build

# Windows NSIS installer
pnpm --filter @clio-reader/desktop build:win

# Windows portable (no install required)
pnpm --filter @clio-reader/desktop build:win:portable

# Linux AppImage + .deb
pnpm --filter @clio-reader/desktop build:linux
```

Output files will be in `apps/desktop/release/`.

### Testing the Build

1. Run `pnpm --filter @clio-reader/desktop build:win` (o `build:linux`)
2. Find the artifact in `release/`
3. Run it on a Windows/Linux machine
4. Verify the app launches and all features work
5. Optional: `pnpm --filter @clio-reader/desktop exec node scripts/verify-win-build.mjs` (o `verify-linux-build.mjs`)

### Creating a Release

1. Merge a `main`: `release.yml` calcula la versión (`scripts/next-version.mjs`), genera notas, compila Linux y Windows y publica el GitHub Release con `SHA256SUMS.txt` (ver [`17-continuous-release.md`](./17-continuous-release.md))
2. Probar instalación/actualización en una máquina limpia con los artefactos del release

## File Structure

```
apps/desktop/
├── electron-builder.yml    # Builder configuration
├── resources/
│   ├── icon.png            # Placeholder PNG icon
│   └── icon.ico            # Placeholder ICO icon
├── scripts/
│   └── generate-icons.js   # Icon generation script
├── release/                # Build output (gitignored)
└── package.json            # Build scripts
```

## CI

| Workflow           | Trigger                                               | Qué ejecuta                                                                       |
| ------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `ci.yml`           | push a `main` + PR + `workflow_call`                  | format, lint, type-check y tests (gate obligatorio)                               |
| `build-checks.yml` | PR (paths de `apps/desktop/**`)                       | `build:linux` + `build:win` (sin artefactos)                                      |
| `release.yml`      | push a `main` + manual                                | `ci.yml` → versión + notas → builds Linux/Windows → GitHub Release con SHA256SUMS |
| `pages.yml`        | push a `main` (`site/**`), tras cada release y manual | Página de descargas en GitHub Pages                                               |

Los gate de calidad (format/check/lint/test) los cubre `ci.yml` en cada PR.

## Notes

- The `release/` directory is gitignored
- Icons are placeholders; replace before production release
- NSIS installer preserves user data on uninstall (`deleteAppDataOnUninstall: false`)
- User data is stored in `%APPDATA%/clio-reader/clio-reader/` (Electron userData path) en producción y en la variante con sufijo `-dev` en desarrollo (`%APPDATA%/clio-reader-dev/clio-reader/`)
