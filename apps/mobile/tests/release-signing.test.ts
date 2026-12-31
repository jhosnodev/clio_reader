import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { applyReleaseSigning, ReleaseSigningPatchError } =
  require('../plugins/release-signing.cjs') as {
    applyReleaseSigning: (contents: string) => string;
    ReleaseSigningPatchError: new (message: string) => Error;
  };

const EXPO_BUILD_GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled enableProguardInReleaseBuilds
        }
    }
}
`;

describe('applyReleaseSigning', () => {
  it('añade la firma release desde variables de entorno y la usa solo en release', () => {
    const patched = applyReleaseSigning(EXPO_BUILD_GRADLE);

    expect(patched).toContain("storeFile file(System.getenv('CLIO_ANDROID_KEYSTORE_PATH'))");
    expect(patched).toContain("keyAlias System.getenv('CLIO_ANDROID_KEY_ALIAS')");
    expect(patched).toMatch(
      /release \{\s*\/\/ Caution![^\n]*\n\s*signingConfig System\.getenv\('CLIO_ANDROID_KEYSTORE_PATH'\) \? signingConfigs\.release : signingConfigs\.debug/,
    );
    expect(patched).toMatch(/debug \{\s*signingConfig signingConfigs\.debug\s*\}/);
  });

  it('es idempotente', () => {
    const once = applyReleaseSigning(EXPO_BUILD_GRADLE);
    expect(applyReleaseSigning(once)).toBe(once);
  });

  it('falla con un error tipado si la plantilla cambió', () => {
    expect(() => applyReleaseSigning('android {}')).toThrow(ReleaseSigningPatchError);
  });
});
