import { prisma } from '@1122/database';
import type {
  MemoryComparison,
  OriginalityCandidate,
  OriginalityRepository,
} from './originality.js';

export class PrismaOriginalityRepository implements OriginalityRepository {
  async loadCandidates(
    limit: number,
    embeddingModel: string,
    contentId?: string,
  ): Promise<OriginalityCandidate[]> {
    const candidates = await prisma.content.findMany({
      where: { ...(contentId ? { id: contentId } : {}), status: 'DRAFT', originalityScore: null },
      include: { variants: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000);
    const historical = await prisma.content.findMany({
      where: {
        createdAt: { gte: since },
        status: {
          in: [
            'REVIEW',
            'APPROVED',
            'POSTIZ_PENDING',
            'POSTIZ_SUBMITTED',
            'SCHEDULED',
            'PUBLISHED',
            'REJECTED',
          ],
        },
      },
      include: {
        variants: true,
        embeddings: { where: { kind: 'CONTENT_MEMORY', model: embeddingModel }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const comparisons: MemoryComparison[] = historical.map((content) => ({
      contentId: content.id,
      text: memoryText(content),
      ...(content.embeddings[0]?.vector ? { vector: content.embeddings[0].vector } : {}),
    }));
    return candidates.map((content) => ({
      contentId: content.id,
      text: memoryText(content),
      comparisons: comparisons.filter((comparison) => comparison.contentId !== content.id),
    }));
  }

  async storeResult(input: {
    contentId: string;
    text: string;
    vector: number[];
    embeddingModel: string;
    score: number;
    closestContentId?: string;
    rejected: boolean;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.contentEmbedding.upsert({
        where: {
          contentId_kind_model: {
            contentId: input.contentId,
            kind: 'CONTENT_MEMORY',
            model: input.embeddingModel,
          },
        },
        create: {
          contentId: input.contentId,
          kind: 'CONTENT_MEMORY',
          model: input.embeddingModel,
          text: input.text,
          vector: input.vector,
        },
        update: { text: input.text, vector: input.vector, createdAt: new Date() },
      });
      await tx.content.update({
        where: { id: input.contentId },
        data: {
          originalityScore: input.score,
          ...(input.rejected ? { status: 'REJECTED' } : {}),
        },
      });
      if (input.rejected) {
        await tx.auditLog.create({
          data: {
            actor: 'originality-engine',
            action: 'CONTENT_REJECTED',
            entityType: 'Content',
            entityId: input.contentId,
            metadata: {
              reason: 'REPETITIVE',
              score: input.score,
              closestContentId: input.closestContentId ?? null,
            },
          },
        });
      }
    });
  }
}

function memoryText(content: {
  title: string | null;
  coreIdea: string;
  variants: Array<{ title: string | null; caption: string | null; description: string | null }>;
}): string {
  return [
    content.title,
    content.coreIdea,
    ...content.variants.flatMap((variant) => [variant.title, variant.caption, variant.description]),
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n');
}
