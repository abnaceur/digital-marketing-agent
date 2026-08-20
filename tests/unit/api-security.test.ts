import { describe, expect, it } from 'vitest';
import { adminAuthDecision, safeSettingsKey } from '../../apps/api/src/security.js';

describe('admin API security', () => {
  it('keeps health endpoints public and protects all admin API routes', () => {
    expect(
      adminAuthDecision({ path: '/health', configuredToken: 'secret', nodeEnv: 'production' }),
    ).toEqual({ allowed: true });
    expect(
      adminAuthDecision({ path: '/api/review', configuredToken: 'secret', nodeEnv: 'production' }),
    ).toMatchObject({ allowed: false, status: 401 });
    expect(
      adminAuthDecision({
        path: '/api/review',
        token: 'secret',
        configuredToken: 'secret',
        nodeEnv: 'production',
      }),
    ).toEqual({ allowed: true });
  });

  it('fails closed in production when the admin token is not configured', () => {
    expect(adminAuthDecision({ path: '/api/dashboard', nodeEnv: 'production' })).toMatchObject({
      allowed: false,
      status: 503,
    });
    expect(adminAuthDecision({ path: '/api/dashboard', nodeEnv: 'development' })).toEqual({
      allowed: true,
    });
  });

  it('never exposes arbitrary or secret setting keys to mutation', () => {
    expect(safeSettingsKey('daily_content_target')).toBe(true);
    expect(safeSettingsKey('content_channels')).toBe(true);
    expect(safeSettingsKey('POSTIZ_API_KEY')).toBe(false);
    expect(safeSettingsKey('database_password')).toBe(false);
  });
});
