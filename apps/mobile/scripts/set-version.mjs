import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

export class InvalidAppVersionError extends Error {
  constructor(version) {
    super(`Versión inválida: "${version}" (se esperaba MAJOR.MINOR.PATCH)`);
    this.name = 'InvalidAppVersionError';
  }
}

/** versionCode de Android que crece con la versión: MAJOR*1e6 + MINOR*1e3 + PATCH. */
export function androidVersionCode(version) {
  const match = VERSION_PATTERN.exec(String(version).trim());
  if (!match) throw new InvalidAppVersionError(version);
  const [major, minor, patch] = match.slice(1).map(Number);
  if (minor > 999 || patch > 999) throw new InvalidAppVersionError(version);
  return major * 1_000_000 + minor * 1_000 + patch;
}

export function withAppVersion(appConfig, version) {
  const versionCode = androidVersionCode(version);
  return {
    ...appConfig,
    expo: {
      ...appConfig.expo,
      version,
      android: { ...appConfig.expo.android, versionCode },
    },
  };
}

function main() {
  const version = process.argv[2];
  if (!version) {
    console.error('Uso: node scripts/set-version.mjs <MAJOR.MINOR.PATCH>');
    process.exit(1);
  }
  const appJsonPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'app.json');
  const updated = withAppVersion(JSON.parse(readFileSync(appJsonPath, 'utf8')), version);
  writeFileSync(appJsonPath, `${JSON.stringify(updated, null, 2)}\n`);
  console.log(
    `[set-version] app.json → ${version} (versionCode ${updated.expo.android.versionCode})`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
