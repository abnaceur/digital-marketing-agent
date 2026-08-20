import { prisma, type Prisma, type PrismaClient } from '@1122/database';
import type { ContentState, RiskLevel } from '@1122/shared';
import type {
  ApprovalCandidate,
  ApprovalRepository,
  ContentEdit,
  EditorialFeedbackReason,
} from './approval-service.js';

function riskLevel(value: string): RiskLevel {
  return value === 'HIGH' || value === 'MEDIUM' ? value : 'LOW';
}

export class PrismaApprovalRepository implements ApprovalRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  async getCandidate(contentId: string): Promise<ApprovalCandidate | null> {
    const content = await this.client.content.findUnique({
      where: { id: contentId },
      include: {
        reviews: { orderBy: { createdAt: 'desc' }, take: 1 },
        variants: {
          select: { publications: { select: { id: true }, take: 1 } },
        },
      },
    });
    if (!content) return null;
    return {
      id: content.id,
      status: content.status as ContentState,
      riskLevel: riskLevel(content.riskLevel),
      scores: {
        ...(content.humanVoiceScore === null ? {} : { humanVoice: content.humanVoiceScore }),
        ...(content.originalityScore === null ? {} : { originality: content.originalityScore }),
        ...(content.brandScore === null ? {} : { brand: content.brandScore }),
        ...(content.factConfidence === null ? {} : { factConfidence: content.factConfidence }),
        ...(content.editorialScore === null ? {} : { editorial: content.editorialScore }),
      },
      ...(content.reviews[0] ? { latestReviewDecision: content.reviews[0].decision } : {}),
      hasPublications: content.variants.some((variant) => variant.publications.length > 0),
    };
  }

  markApproved(contentId: string, actor: string): Promise<unknown> {
    return this.client.$transaction(async (tx) => {
      const before = await tx.content.findUniqueOrThrow({ where: { id: contentId } });
      const updated = await tx.content.update({
        where: { id: contentId },
        data: { status: 'APPROVED' },
      });
      await tx.auditLog.create({
        data: {
          actor,
          action: 'CONTENT_APPROVED',
          entityType: 'Content',
          entityId: contentId,
          before: { status: before.status },
          after: { status: updated.status, riskLevel: before.riskLevel },
        },
      });
      return updated;
    });
  }

  reject(
    contentId: string,
    actor: string,
    reason: EditorialFeedbackReason,
    note?: string,
  ): Promise<unknown> {
    return this.client.$transaction(async (tx) => {
      const content = await tx.content.findUniqueOrThrow({
        where: { id: contentId },
        include: { reviews: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      const review = content.reviews[0];
      if (review) {
        await tx.editorialFeedback.create({
          data: { reviewId: review.id, reason, ...(note ? { note } : {}) },
        });
      }
      const updated = await tx.content.update({
        where: { id: contentId },
        data: { status: 'REJECTED' },
      });
      await tx.auditLog.create({
        data: {
          actor,
          action: 'CONTENT_REJECTED',
          entityType: 'Content',
          entityId: contentId,
          before: { status: content.status },
          after: { status: updated.status },
          metadata: { reason, ...(note ? { note } : {}) },
        },
      });
      return updated;
    });
  }

  edit(contentId: string, actor: string, edit: ContentEdit): Promise<unknown> {
    return this.client.$transaction(async (tx) => {
      const content = await tx.content.findUniqueOrThrow({
        where: { id: contentId },
        include: { variants: true },
      });
      const latest = await tx.contentRevision.aggregate({
        where: { contentId },
        _max: { revision: true },
      });
      await tx.contentRevision.create({
        data: {
          contentId,
          revision: (latest._max.revision ?? 0) + 1,
          snapshot: JSON.parse(JSON.stringify(content)) as Prisma.InputJsonValue,
          reason: 'MANUAL_EDIT',
          createdBy: actor,
        },
      });
      for (const variant of edit.variants ?? []) {
        if (!content.variants.some((current) => current.id === variant.id)) {
          throw new Error(`Variant ${variant.id} does not belong to content ${contentId}`);
        }
        await tx.contentVariant.update({
          where: { id: variant.id },
          data: {
            ...(variant.title !== undefined ? { title: variant.title } : {}),
            ...(variant.caption !== undefined ? { caption: variant.caption } : {}),
            ...(variant.description !== undefined ? { description: variant.description } : {}),
            ...(variant.hashtags !== undefined ? { hashtags: variant.hashtags } : {}),
            ...(variant.callToAction !== undefined ? { callToAction: variant.callToAction } : {}),
          },
        });
      }
      const updated = await tx.content.update({
        where: { id: contentId },
        data: {
          ...(edit.coreIdea ? { coreIdea: edit.coreIdea } : {}),
          status: 'DRAFT',
          humanVoiceScore: null,
          originalityScore: null,
          brandScore: null,
          factConfidence: null,
          editorialScore: null,
        },
      });
      await tx.auditLog.create({
        data: {
          actor,
          action: 'CONTENT_EDITED',
          entityType: 'Content',
          entityId: contentId,
          before: { status: content.status },
          after: { status: updated.status },
        },
      });
      return updated;
    });
  }

  queueRegeneration(contentId: string, actor: string): Promise<unknown> {
    return this.client.$transaction(async (tx) => {
      const content = await tx.content.findUniqueOrThrow({
        where: { id: contentId },
        include: {
          variants: true,
          claims: { include: { sources: { select: { id: true } } } },
          reviews: {
            include: { feedback: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
      const latest = await tx.contentRevision.aggregate({
        where: { contentId },
        _max: { revision: true },
      });
      const revision = (latest._max.revision ?? 0) + 1;
      await tx.contentRevision.create({
        data: {
          contentId,
          revision,
          snapshot: JSON.parse(JSON.stringify(content)) as Prisma.InputJsonValue,
          reason: 'REGENERATION_REQUESTED',
          createdBy: actor,
        },
      });
      await tx.contentVariant.deleteMany({ where: { contentId } });
      await tx.contentClaim.deleteMany({ where: { contentId } });
      const updated = await tx.content.update({
        where: { id: contentId },
        data: {
          title: null,
          status: 'IDEA',
          humanVoiceScore: null,
          originalityScore: null,
          brandScore: null,
          factConfidence: null,
          editorialScore: null,
        },
      });
      await tx.auditLog.create({
        data: {
          actor,
          action: 'CONTENT_REGENERATION_REQUESTED',
          entityType: 'Content',
          entityId: contentId,
          before: {
            status: content.status,
            variantCount: content.variants.length,
            claimCount: content.claims.length,
          },
          after: { status: updated.status, variantCount: 0, claimCount: 0 },
          metadata: { revision },
        },
      });
      return updated;
    });
  }
}
