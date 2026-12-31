'use strict';

const RELEASE_SIGNING_MARKER = '// clio-release-signing';

const RELEASE_SIGNING_CONFIG = `        release {
            ${RELEASE_SIGNING_MARKER}
            if (System.getenv('CLIO_ANDROID_KEYSTORE_PATH')) {
                storeFile file(System.getenv('CLIO_ANDROID_KEYSTORE_PATH'))
                storePassword System.getenv('CLIO_ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('CLIO_ANDROID_KEY_ALIAS')
                keyPassword System.getenv('CLIO_ANDROID_KEY_PASSWORD')
            }
        }
`;

const RELEASE_SIGNING_SELECTOR =
  "signingConfig System.getenv('CLIO_ANDROID_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug";

class ReleaseSigningPatchError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReleaseSigningPatchError';
  }
}

/**
 * Añade una firma de release leída de variables de entorno al build.gradle de la app.
 * Sin CLIO_ANDROID_KEYSTORE_PATH el release sigue firmándose con la clave de debug.
 */
function applyReleaseSigning(contents) {
  if (contents.includes(RELEASE_SIGNING_MARKER)) return contents;

  const signingBlock = /(signingConfigs\s*\{\s*\n)/;
  if (!signingBlock.test(contents)) {
    throw new ReleaseSigningPatchError('No se encontró signingConfigs en app/build.gradle');
  }
  let patched = contents.replace(signingBlock, `$1${RELEASE_SIGNING_CONFIG}`);

  const releaseBuildType =
    /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!releaseBuildType.test(patched)) {
    throw new ReleaseSigningPatchError('No se encontró el buildType release en app/build.gradle');
  }
  patched = patched.replace(releaseBuildType, `$1${RELEASE_SIGNING_SELECTOR}`);
  return patched;
}

function withReleaseSigning(config) {
  const { withAppBuildGradle } = require('expo/config-plugins');
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      throw new ReleaseSigningPatchError('Solo se admite app/build.gradle en Groovy');
    }
    modConfig.modResults.contents = applyReleaseSigning(modConfig.modResults.contents);
    return modConfig;
  });
}

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
module.exports.ReleaseSigningPatchError = ReleaseSigningPatchError;
