import { describe, expect, it } from 'vitest';
import {
  deriveInsights,
  performanceScore,
  type PerformanceSample,
} from '../../packages/analytics/src/learning.js';
import { applyPerformanceInsights } from '../../packages/strategy/src/repository.js';

function sample(index: number, overrides: Partial<PerformanceSample> = {}): PerformanceSample {
  return {
    publicationId: `publication-${index}`,
    pillar: index < 5 ? 'BUILDERS' : 'LEARNING',
    format: 'SHORT_VIDEO',
    platform: index < 5 ? 'INSTAGRAM' : 'LINKEDIN',
    hook: index < 5 ? 'What changes when builders use agents?' : 'A direct learning observation',
    publishingHour: 8,
    metrics: {
      impressions: 1_000,
      likes: index < 5 ? 100 : 10,
      comments: index < 5 ? 20 : 2,
      shares: index < 5 ? 10 : 1,
      clicks: index < 5 ? 15 : 1,
    },
    ...overrides,
  };
}

describe('performance learning', () => {
  it('derives sample-aware insights rather than reacting to one post', () => {
    expect(deriveInsights([sample(0), sample(1), sample(2), sample(3)], 5)).toEqual([]);

    const insights = deriveInsights(
      Array.from({ length: 10 }, (_, index) => sample(index)),
      5,
    );
    const builders = insights.find(
      (insight) => insight.type === 'TOPIC' && insight.evidence.key === 'BUILDERS',
    );
    expect(builders).toMatchObject({ sampleSize: 5, confidence: 55 });
    expect(builders?.evidence.liftPercent).toBeGreaterThan(0);
  });

  it('weights meaningful engagement and conversions above likes alone', () => {
    const shallow = sample(1, { metrics: { impressions: 1_000, likes: 100 } });
    const meaningful = sample(2, {
      metrics: { impressions: 1_000, likes: 30, comments: 20, shares: 15, clicks: 20 },
    });
    expect(performanceScore(meaningful)).toBeGreaterThan(performanceScore(shallow));
  });

  it('uses only sufficiently confident persisted insights as a bounded planning signal', () => {
    const candidates = [
      {
        id: 'builders',
        sourceType: 'ORIGINAL' as const,
        sourceReference: 'original:1',
        coreIdea: 'A builder practice',
        pillar: 'BUILDERS' as const,
        objective: 'EDUCATE',
        score: 75,
        authenticMedia: false,
      },
    ];
    expect(
      applyPerformanceInsights(candidates, [
        {
          type: 'TOPIC',
          confidence: 55,
          evidence: { key: 'BUILDERS', liftPercent: 35 },
        },
      ])[0]?.score,
    ).toBe(82);
    expect(
      applyPerformanceInsights(candidates, [
        {
          type: 'TOPIC',
          confidence: 30,
          evidence: { key: 'BUILDERS', liftPercent: 500 },
        },
      ])[0]?.score,
    ).toBe(75);
  });
});
