import { describe, expect, it } from 'vitest';
import {
  defaultContentChannels,
  normalizeContentChannels,
  targetPlatformsForSource,
} from '../../packages/shared/src/index.js';
import {
  SettingValidationError,
  validateContentChannels,
} from '../../apps/api/src/settings-validation.js';

describe('content channel settings', () => {
  it('preserves the existing standard and video defaults', () => {
    expect(normalizeContentChannels(undefined)).toEqual(defaultContentChannels);
    expect(targetPlatformsForSource(undefined, 'RESEARCH')).toEqual(['INSTAGRAM', 'LINKEDIN', 'X']);
    expect(targetPlatformsForSource(undefined, 'VIDEO')).toEqual([
      'INSTAGRAM',
      'LINKEDIN',
      'YOUTUBE',
      'TIKTOK',
    ]);
  });

  it('resolves configured channels by content kind', () => {
    const setting = {
      standard: ['FACEBOOK', 'THREADS'],
      video: ['YOUTUBE', 'X'],
    };
    expect(targetPlatformsForSource(setting, 'ORIGINAL')).toEqual(['FACEBOOK', 'THREADS']);
    expect(targetPlatformsForSource(setting, 'VIDEO')).toEqual(['YOUTUBE', 'X']);
  });

  it('validates supported, unique, non-empty groups', () => {
    expect(
      validateContentChannels({
        standard: ['INSTAGRAM', 'LINKEDIN'],
        video: ['YOUTUBE'],
      }),
    ).toEqual({ standard: ['INSTAGRAM', 'LINKEDIN'], video: ['YOUTUBE'] });

    expect(() => validateContentChannels({ standard: [], video: ['YOUTUBE'] })).toThrow(
      SettingValidationError,
    );
    expect(() => validateContentChannels({ standard: ['YOUTUBE'], video: ['YOUTUBE'] })).toThrow(
      /unsupported/,
    );
    expect(() => validateContentChannels({ standard: ['X', 'X'], video: ['YOUTUBE'] })).toThrow(
      /duplicated/,
    );
  });

  it('falls back safely when stored settings are malformed', () => {
    expect(normalizeContentChannels({ standard: ['YOUTUBE'], video: ['NOT_A_PLATFORM'] })).toEqual(
      defaultContentChannels,
    );
  });
});
