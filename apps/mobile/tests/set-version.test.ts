import { describe, expect, it } from 'vitest';

import {
  androidVersionCode,
  InvalidAppVersionError,
  withAppVersion,
} from '../scripts/set-version.mjs';

describe('androidVersionCode', () => {
  it('crece con cada versión', () => {
    expect(androidVersionCode('0.1.9')).toBeLessThan(androidVersionCode('0.2.0'));
    expect(androidVersionCode('0.9.999')).toBeLessThan(androidVersionCode('1.0.0'));
    expect(androidVersionCode('1.2.3')).toBe(1_002_003);
  });

  it('rechaza versiones inválidas', () => {
    expect(() => androidVersionCode('v1.2')).toThrow(InvalidAppVersionError);
    expect(() => androidVersionCode('1.1000.0')).toThrow(InvalidAppVersionError);
  });
});

describe('withAppVersion', () => {
  it('fija version y versionCode sin tocar el resto de app.json', () => {
    const updated = withAppVersion(
      {
        expo: {
          name: 'Clio Reader',
          version: '1.0.0',
          android: { package: 'com.clio_reader.mobile' },
        },
      },
      '0.4.2',
    );
    expect(updated.expo).toEqual({
      name: 'Clio Reader',
      version: '0.4.2',
      android: { package: 'com.clio_reader.mobile', versionCode: 4_002 },
    });
  });
});
