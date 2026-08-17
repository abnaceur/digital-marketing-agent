import { describe, expect, it } from 'vitest';
import {
  MARKETING_WORKFORCE_TASKS,
  validTaskReference,
  workforceTask,
  workforceTokenDecision,
} from '../../apps/api/src/workforce-api.js';

describe('AI workforce integration contract', () => {
  it('shares only predefined executable marketing tasks', () => {
    expect(MARKETING_WORKFORCE_TASKS.map(({ id }) => id)).toEqual([
      'daily-research',
      'daily-plan',
      'generate-content',
      'editorial-review',
      'process-videos',
      'sync-metrics',
      'performance-learning',
      'submit-approved',
    ]);
    expect(workforceTask('daily-research')?.workflowType).toBe('dailyResearchWorkflow');
    expect(workforceTask('shell-command')).toBeUndefined();
  });

  it('fails closed and compares the integration bearer token', () => {
    const token = 'a-secure-workforce-integration-token-123';
    expect(workforceTokenDecision(token, token)).toEqual({ allowed: true });
    expect(workforceTokenDecision('wrong', token)).toMatchObject({ allowed: false, status: 401 });
    expect(workforceTokenDecision(undefined, undefined)).toMatchObject({
      allowed: false,
      status: 503,
    });
  });

  it('bounds task references', () => {
    expect(validTaskReference('content:123')).toBe(true);
    expect(validTaskReference('bad\nreference')).toBe(false);
    expect(validTaskReference('x'.repeat(501))).toBe(false);
  });
});
