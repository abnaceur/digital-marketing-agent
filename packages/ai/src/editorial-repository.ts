import { prisma } from '@1122/database';
import type { EditorialAssessment, EditorialCandidate, EditorialRepository } from './editorial.js';

export class PrismaEditorialRepository implements EditorialRepository {
  async loadCandidates(limit: number, contentId?: string): Promise<EditorialCandidate[]> {
    const contents = await prisma.content.findMany({
      where: {
        ...(contentId ? { id: contentId } : {}),
        status: { in: ['DRAFT', 'REVIEW'] },
        originalityScore: { gte: 75 },
        editorialScore: null,
      },
      include: {
        variants: true,
        claims: { include: { sources: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: limit * 3,
    });
    return contents
      .filter((content) => mediaIsReady(content.variants))
      .map((content) => ({
        id: content.id,
        ...(content.title ? { title: content.title } : {}),
        coreIdea: content.coreIdea,
        originalityScore: content.originalityScore ?? 0,
        ...(content.brandScore === null ? {} : { brandScore: content.brandScore }),
        variants: content.variants.map((variant) => ({
          platform: variant.platform,
          ...(variant.title ? { title: variant.title } : {}),
          ...(variant.caption ? { caption: variant.caption } : {}),
          ...(variant.description ? { description: variant.description } : {}),
        })),
        claims: content.claims.map((claim) => ({
          id: claim.id,
          claim: claim.claim,
          confidence: claim.confidence,
          sources: claim.sources.map((source) => ({
            id: source.id,
            title: source.title,
            url: source.url,
            summary: source.summary,
            status: source.status,
          })),
        })),
      }))
      .slice(0, limit);
  }

  async storeReview(input: EditorialAssessment): Promise<void> {
    await prisma.$transaction(async (tx) => {
      for (const assessment of input.factCheck.assessments) {
        await tx.contentClaim.update({
          where: { id: assessment.claimId },
          data: {
            confidence: assessment.supported ? assessment.confidence : 0,
            verifiedAt: new Date(),
          },
        });
      }
      const review = await tx.editorialReview.create({
        data: {
          contentId: input.candidate.id,
          meaningfulness: input.critique.meaningfulness,
          humanVoice: input.humanVoiceScore,
          originality: input.candidate.originalityScore,
          brandAlignment: input.brandScore,
          factualConfidence: input.factConfidence,
          clarity: input.critique.clarity,
          platformFit: input.critique.platformFit,
          totalScore: input.editorialScore,
          decision: input.decision,
          reviewer: 'ai-editorial-critic',
        },
      });
      for (const reason of input.feedbackReasons) {
        await tx.editorialFeedback.create({
          data: { reviewId: review.id, reason },
        });
      }
      const before = await tx.content.findUniqueOrThrow({
        where: { id: input.candidate.id },
        select: { status: true },
      });
      const after = await tx.content.update({
        where: { id: input.candidate.id },
        data: {
          status: input.decision === 'PASS' ? 'REVIEW' : 'REJECTED',
          humanVoiceScore: input.humanVoiceScore,
          factConfidence: input.factConfidence,
          brandScore: input.brandScore,
          editorialScore: input.editorialScore,
          riskLevel: input.riskLevel,
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'editorial-agent',
          action: input.decision === 'PASS' ? 'CONTENT_REVIEW_READY' : 'CONTENT_REJECTED',
          entityType: 'Content',
          entityId: input.candidate.id,
          before: { status: before.status },
          after: { status: after.status },
          metadata: {
            editorialScore: input.editorialScore,
            riskLevel: input.riskLevel,
            feedbackReasons: input.feedbackReasons,
            ...(input.engineTraces
              ? { engineLogs: input.engineTraces.map((trace) => trace.logReference) }
              : {}),
          },
        },
      });
    });
  }
}

function mediaIsReady(variants: Array<{ format: string; mediaAssetIds: string[] }>): boolean {
  return variants.every((variant) => {
    const requiresMedia = ['IMAGE', 'CAROUSEL', 'SHORT_VIDEO', 'LONG_VIDEO'].includes(
      variant.format,
    );
    return !requiresMedia || variant.mediaAssetIds.length > 0;
  });
}
