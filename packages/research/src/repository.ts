import { prisma } from '@1122/database';
import type { ResearchRepository, VerifiedResearchItem } from './types.js';

export class PrismaResearchRepository implements ResearchRepository {
  async upsert(item: VerifiedResearchItem): Promise<{ id: string; created: boolean }> {
    const existing = await prisma.researchItem.findUnique({
      where: { url: item.url },
      select: { id: true },
    });
    const record = await prisma.researchItem.upsert({
      where: { url: item.url },
      create: item,
      update: {
        title: item.title,
        summary: item.summary,
        category: item.category,
        sourceDomain: item.sourceDomain,
        sourceQualityScore: item.sourceQualityScore,
        relevanceScore: item.relevanceScore,
        status: item.status,
        retrievedAt: item.retrievedAt,
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
      },
      select: { id: true },
    });
    return { id: record.id, created: !existing };
  }
}
