import { describe, expect, it } from 'vitest';
import {
  TrendAnalysisService,
  groupSimilarResearch,
  type RankedTrend,
  type TrendRepository,
  type TrendResearchItem,
} from '../../packages/research/src/trend-analysis.js';

const now = new Date('2026-08-14T06:30:00Z');

function item(overrides: Partial<TrendResearchItem> = {}): TrendResearchItem {
  return {
    id: 'research-1',
    title: 'AI coding agents change programming education',
    summary: 'A university reports how students learn software engineering with coding agents.',
    category: 'AI_EDUCATION',
    sourceQualityScore: 95,
    relevanceScore: 90,
    publishedAt: new Date('2026-08-14T05:00:00Z'),
    retrievedAt: now,
    ...overrides,
  };
}

class MemoryTrendRepository implements TrendRepository {
  stored = new Map<string, RankedTrend>();
  constructor(private readonly items: TrendResearchItem[]) {}

  async listVerifiedSince(): Promise<TrendResearchItem[]> {
    return this.items;
  }

  async upsert(trend: RankedTrend): Promise<{ id: string; created: boolean }> {
    const created = !this.stored.has(trend.fingerprint);
    this.stored.set(trend.fingerprint, trend);
    return { id: `trend-${this.stored.size}`, created };
  }
}

describe('trend analysis', () => {
  it('groups similar coverage into one trend', () => {
    const groups = groupSimilarResearch([
      item(),
      item({ id: 'research-2', title: 'Programming education changes with AI coding agents' }),
      item({ id: 'research-3', title: 'New robotics hardware for desert agriculture' }),
    ]);
    expect(groups.map((group) => group.length)).toEqual([2, 1]);
  });

  it('scores, ranks, and persists qualified trends idempotently', async () => {
    const repository = new MemoryTrendRepository([
      item(),
      item({ id: 'research-2', title: 'Programming education changes with AI coding agents' }),
      item({
        id: 'research-low',
        title: 'Unrelated quarterly office update',
        summary: 'An internal office update.',
        relevanceScore: 20,
        sourceQualityScore: 60,
      }),
    ]);
    const service = new TrendAnalysisService(repository, 65);
    const first = await service.run(now);
    const second = await service.run(now);
    expect(first).toMatchObject({ considered: 3, qualified: 1, created: 1, updated: 0 });
    expect(second).toMatchObject({ considered: 3, qualified: 1, created: 0, updated: 1 });
    expect(first.trends[0]).toMatchObject({
      researchItemIds: ['research-1', 'research-2'],
      angle: expect.stringContaining('learning to build with AI'),
    });
    expect(first.trends[0]!.totalScore).toBeGreaterThanOrEqual(65);
  });
});
