import { prisma, type Prisma } from '@1122/database';
import type {
  ContentDraftRecord,
  ContentGenerationRepository,
  StoredGeneration,
} from './content-generation.js';
import type { ContentModelResult, GeneratedContent } from './content-types.js';
import { checkHumanVoice } from './voice-checker.js';
import { schedulePlatformVariant, scheduledTimeForSlot } from '@1122/shared';

export class PrismaContentGenerationRepository implements ContentGenerationRepository {
  async loadDrafts(limit: number, contentId?: string): Promise<ContentDraftRecord[]> {
    const contents = await prisma.content.findMany({
      where: {
        ...(contentId ? { id: contentId } : {}),
        status: { in: ['IDEA', 'FAILED'] },
        variants: { none: {} },
      },
      include: {
        reviews: {
          include: { feedback: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        dailyPlanSlots: {
          include: {
            dailyPlan: {
              select: {
                planDate: true,
                campaign: { select: { postingTimes: true } },
              },
            },
          },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    const recentSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000);
    const recentCaptions = (
      await prisma.contentVariant.findMany({
        where: { createdAt: { gte: recentSince }, caption: { not: null } },
        select: { caption: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
    ).flatMap((variant) => (variant.caption ? [variant.caption] : []));

    return Promise.all(
      contents.map(async (content) => {
        const latestAutomatedRejection = await prisma.auditLog.findFirst({
          where: {
            entityType: 'Content',
            entityId: content.id,
            action: 'CONTENT_REJECTED',
          },
          select: { metadata: true },
          orderBy: { createdAt: 'desc' },
        });
        const reviewFeedback = content.reviews[0]?.feedback.map((item) =>
          item.note ? `${item.reason}: ${item.note}` : item.reason,
        );
        const rejectionFeedback = automatedRejectionFeedback(latestAutomatedRejection?.metadata);
        const regenerationFeedback = reviewFeedback?.length
          ? reviewFeedback
          : rejectionFeedback
            ? [rejectionFeedback]
            : [];

        return {
          id: content.id,
          coreIdea: content.coreIdea,
          pillar: content.pillar === 'ONE_ONE_TWO_TWO' ? '1122' : content.pillar,
          objective: content.objective,
          sourceType: content.sourceType,
          targetPlatforms: content.targetPlatforms,
          ...(content.sourceReference ? { sourceReference: content.sourceReference } : {}),
          ...(content.coverMode ? { coverMode: content.coverMode } : {}),
          sources: await loadSources(content.sourceReference ?? undefined),
          recentCaptions,
          ...(regenerationFeedback.length ? { regenerationFeedback } : {}),
          ...(content.dailyPlanSlots[0]
            ? {
                suggestedScheduledAt: scheduledTimeForSlot(
                  content.dailyPlanSlots[0].dailyPlan.planDate,
                  content.dailyPlanSlots[0].position,
                  process.env.MARKETING_TIMEZONE ?? 'Asia/Dubai',
                  content.dailyPlanSlots[0].dailyPlan.campaign?.postingTimes.join(',') ??
                    process.env.DAILY_PUBLISHING_TIMES,
                ),
              }
            : {}),
        };
      }),
    );
  }

  async storeGeneration(
    draft: ContentDraftRecord,
    generated: GeneratedContent,
    modelResult: Omit<ContentModelResult, 'content'>,
  ): Promise<StoredGeneration> {
    const videoAssetIds = draft.sourceReference?.startsWith('video:')
      ? (
          await prisma.mediaAsset.findMany({
            where: {
              sourceAssetId: draft.sourceReference.slice('video:'.length),
              kind: 'VIDEO_DERIVATIVE_VERTICAL',
            },
            select: { id: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          })
        ).map((asset) => asset.id)
      : [];
    const imageAssetIds = draft.sourceReference?.startsWith('image:')
      ? (
          await prisma.mediaAsset.findMany({
            where: {
              id: draft.sourceReference.slice('image:'.length),
              kind: 'IMAGE_ORIGINAL',
              isOriginal: true,
            },
            select: { id: true },
            take: 1,
          })
        ).map((asset) => asset.id)
      : [];
    const humanVoiceScore = Math.min(
      ...generated.variants.map(
        (variant) =>
          checkHumanVoice([variant.title, variant.caption, variant.description].join('\n')).score,
      ),
    );
    const factConfidence = generated.claims.length
      ? Math.min(...generated.claims.map((claim) => claim.confidence))
      : 100;
    const snapshot = JSON.parse(
      JSON.stringify({
        generated,
        requestedPlatforms: draft.targetPlatforms,
        model: modelResult.model,
        responseId: modelResult.responseId,
        usage: modelResult.usage,
        ...(modelResult.trace ? { engineTrace: modelResult.trace } : {}),
      }),
    ) as Prisma.InputJsonValue;

    await prisma.$transaction(async (tx) => {
      const nextRevision = (await tx.contentRevision.count({ where: { contentId: draft.id } })) + 1;
      await tx.content.update({
        where: { id: draft.id },
        data: {
          title: generated.title,
          coreIdea: generated.coreMessage,
          status: 'DRAFT',
          humanVoiceScore,
          factConfidence,
        },
      });
      await tx.contentRevision.create({
        data: {
          contentId: draft.id,
          revision: nextRevision,
          snapshot,
          reason: 'Initial structured content generation',
          createdBy: `codex:${modelResult.model}`,
        },
      });
      for (const variant of generated.variants) {
        const scheduledAt = draft.suggestedScheduledAt
          ? schedulePlatformVariant(draft.suggestedScheduledAt, variant.platform)
          : undefined;
        await tx.contentVariant.create({
          data: {
            contentId: draft.id,
            platform: variant.platform,
            format: variant.format,
            ...(variant.title ? { title: variant.title } : {}),
            ...(variant.caption ? { caption: variant.caption } : {}),
            ...(variant.description ? { description: variant.description } : {}),
            hashtags: variant.hashtags,
            ...(variant.callToAction ? { callToAction: variant.callToAction } : {}),
            ...(scheduledAt ? { scheduledAt } : {}),
            mediaAssetIds:
              variant.format === 'SHORT_VIDEO'
                ? videoAssetIds
                : variant.format === 'IMAGE'
                  ? imageAssetIds
                  : [],
          },
        });
      }
      for (const claim of generated.claims) {
        await tx.contentClaim.create({
          data: {
            contentId: draft.id,
            claim: claim.claim,
            confidence: claim.confidence,
            verifiedAt: new Date(),
            sources: { connect: claim.sourceIds.map((id) => ({ id })) },
          },
        });
      }
    });
    return {
      contentId: draft.id,
      variantCount: generated.variants.length,
      claimCount: generated.claims.length,
    };
  }

  async markFailed(contentId: string, error: string): Promise<void> {
    await prisma.$transaction([
      prisma.content.update({ where: { id: contentId }, data: { status: 'FAILED' } }),
      prisma.auditLog.create({
        data: {
          actor: 'content-generation',
          action: 'CONTENT_GENERATION_FAILED',
          entityType: 'Content',
          entityId: contentId,
          metadata: { error: error.slice(0, 10_000) },
        },
      }),
    ]);
  }
}

function automatedRejectionFeedback(metadata: Prisma.JsonValue | null | undefined): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const reason = typeof metadata.reason === 'string' ? metadata.reason : null;
  if (!reason) return null;
  const score = typeof metadata.score === 'number' ? ` (score ${metadata.score})` : '';
  const closest =
    typeof metadata.closestContentId === 'string'
      ? `; avoid similarity to content ${metadata.closestContentId}`
      : '';
  return `${reason}${score}${closest}`;
}

async function loadSources(sourceReference?: string) {
  if (sourceReference?.startsWith('workshop:')) {
    const sourceContentId = sourceReference.slice('workshop:'.length);
    const claims = await prisma.contentClaim.findMany({
      where: { contentId: sourceContentId },
      select: { sources: { select: { id: true, title: true, url: true, summary: true } } },
    });
    return [
      ...new Map(claims.flatMap((claim) => claim.sources).map((item) => [item.id, item])).values(),
    ];
  }
  if (!sourceReference?.startsWith('trend:')) return [];
  const trend = await prisma.trend.findUnique({
    where: { id: sourceReference.slice('trend:'.length) },
    select: { researchItemIds: true },
  });
  if (!trend) return [];
  return prisma.researchItem.findMany({
    where: { id: { in: trend.researchItemIds }, status: { in: ['VERIFIED', 'USED'] } },
    select: { id: true, title: true, url: true, summary: true },
  });
}
