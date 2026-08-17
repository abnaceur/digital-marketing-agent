import { prisma } from '@1122/database';
import type { RankedTrend, TrendRepository, TrendResearchItem } from './trend-analysis.js';

export class PrismaTrendRepository implements TrendRepository {
  async listVerifiedSince(since: Date): Promise<TrendResearchItem[]> {
    const items = await prisma.researchItem.findMany({
      where: { status: 'VERIFIED', retrievedAt: { gte: since }, relevanceScore: { gte: 40 } },
      select: {
        id: true,
        title: true,
        summary: true,
        category: true,
        sourceQualityScore: true,
        relevanceScore: true,
        publishedAt: true,
        retrievedAt: true,
      },
      orderBy: [{ relevanceScore: 'desc' }, { retrievedAt: 'desc' }],
    });
    return items.map(({ publishedAt, ...item }) => ({
      ...item,
      ...(publishedAt ? { publishedAt } : {}),
    }));
  }

  async upsert(trend: RankedTrend): Promise<{ id: string; created: boolean }> {
    const existing = await prisma.trend.findUnique({
      where: { fingerprint: trend.fingerprint },
      select: { id: true },
    });
    const record = await prisma.trend.upsert({
      where: { fingerprint: trend.fingerprint },
      create: trend,
      update: trend,
      select: { id: true },
    });
    return { id: record.id, created: !existing };
  }
}
