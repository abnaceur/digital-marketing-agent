import { describe, expect, it } from 'vitest';
import { insightConfidence, normalizePostizAnalytics } from '../../packages/analytics/src/index.js';

describe('analytics normalization', () => {
  it('normalizes only available metrics', () => {
    expect(
      normalizePostizAnalytics([
        { label: 'Likes', data: [{ total: '7', date: '2026-08-14' }] },
        { label: 'Unknown', data: [{ total: '99', date: '2026-08-14' }] },
      ]),
    ).toEqual({ likes: 7 });
  });

  it('does not overfit tiny samples', () => {
    expect(insightConfidence(1)).toBe(10);
    expect(insightConfidence(40)).toBe(90);
  });
});
