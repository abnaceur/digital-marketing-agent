import { describe, expect, it } from 'vitest';
import {
  buildPerformanceDashboard,
  type PerformancePublication,
} from '../../apps/api/src/performance-insights.js';

const now = new Date('2026-08-17T12:00:00.000Z');

function publication(
  id: string,
  daysAgo: number,
  overrides: Partial<PerformancePublication> = {},
): PerformancePublication {
  return {
    id,
    title: `Post ${id}`,
    platform: 'LINKEDIN',
    format: 'TEXT',
    pillar: 'BUILDERS',
    publishedAt: new Date(now.getTime() - daysAgo * 86_400_000),
    capturedAt: new Date(now.getTime() - 3_600_000),
    metrics: {
      impressions: 1_000,
      likes: 50,
      comments: 10,
      shares: 5,
      saves: 5,
      clicks: 20,
      completionRate: 40,
    },
    ...overrides,
  };
}

describe('performance insights dashboard', () => {
  it('aggregates measured coverage, engagement, comparisons, and breakdowns', () => {
    const dashboard = buildPerformanceDashboard(
      [
        publication('current', 5),
        publication('previous', 35, { platform: 'INSTAGRAM' }),
        publication('unmeasured', 2, { metrics: undefined, capturedAt: undefined }),
      ],
      now,
    );

    expect(dashboard.overview).toMatchObject({
      publications: 3,
      measured: 2,
      coveragePercent: 67,
      exposure: 2_000,
      engagement: 140,
      meaningfulActions: 60,
      engagementRate: 7,
    });
    expect(dashboard.comparison.current.publications).toBe(2);
    expect(dashboard.comparison.previous.publications).toBe(1);
    expect(dashboard.breakdowns.platform.map((item) => item.key)).toEqual([
      'LINKEDIN',
      'INSTAGRAM',
    ]);
  });

  it('returns explicit null growth when there is no prior-period baseline', () => {
    const dashboard = buildPerformanceDashboard([publication('only', 5)], now);
    expect(dashboard.comparison.exposureChangePercent).toBeNull();
    expect(dashboard.weeklyTrend).toHaveLength(6);
    expect(dashboard.topPosts[0]).toMatchObject({ id: 'only', exposure: 1_000 });
  });

  it('uses the best available exposure metric and reports metric availability', () => {
    const dashboard = buildPerformanceDashboard(
      [
        publication('reach', 3, {
          metrics: { reach: 500, likes: 25 },
        }),
        publication('views', 4, {
          metrics: { views: 250, shares: 5 },
        }),
      ],
      now,
    );
    expect(dashboard.overview.exposure).toBe(750);
    expect(dashboard.metricAvailability).toMatchObject({ reach: 1, views: 1, impressions: 0 });
  });
});
