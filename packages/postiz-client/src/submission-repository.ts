import { relative, resolve, sep } from 'node:path';
import { prisma, type Prisma, type PrismaClient } from '@1122/database';
import type { Platform } from '@1122/shared';
import type { PostizMedia, PostizPost } from './types.js';
import {
  publicationKey,
  type PublicationReservation,
  type SubmissionRepository,
  type SubmissionVariant,
} from './submission.js';

export class PrismaSubmissionRepository implements SubmissionRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  async loadVariants(limit: number, contentId?: string): Promise<SubmissionVariant[]> {
    const variants = await this.client.contentVariant.findMany({
      where: {
        content: { status: { in: ['APPROVED', 'POSTIZ_PENDING'] } },
        ...(contentId ? { contentId } : {}),
        publications: {
          none: { status: { in: ['SUBMITTED', 'SCHEDULED', 'PUBLISHED'] } },
        },
      },
      include: {
        content: {
          include: {
            dailyPlanSlots: {
              include: { dailyPlan: { include: { campaign: true } } },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    const mediaIds = [...new Set(variants.flatMap((variant) => variant.mediaAssetIds))];
    const assets = await this.client.mediaAsset.findMany({ where: { id: { in: mediaIds } } });
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
    return variants.map((variant) => {
      const campaign = variant.content.dailyPlanSlots[0]?.dailyPlan.campaign?.name;
      const campaignId = variant.content.dailyPlanSlots[0]?.dailyPlan.campaign?.id;
      return {
        contentId: variant.contentId,
        variantId: variant.id,
        platform: variant.platform as Platform,
        format: variant.format,
        sourceType: variant.content.sourceType,
        ...(variant.title ? { title: variant.title } : {}),
        ...(variant.caption ? { caption: variant.caption } : {}),
        ...(variant.description ? { description: variant.description } : {}),
        hashtags: variant.hashtags,
        ...(variant.scheduledAt ? { scheduledAt: variant.scheduledAt } : {}),
        ...(campaignId ? { campaignId } : {}),
        ...(campaign ? { campaign } : {}),
        media: variant.mediaAssetIds.map((id) => {
          const asset = assetsById.get(id);
          if (!asset) throw new Error(`Media asset ${id} was not found`);
          return {
            id: asset.id,
            path: resolveRuntimeMediaPath(asset.path),
            mimeType: asset.mimeType,
            kind: asset.kind,
          };
        }),
      };
    });
  }

  async reserve(
    variant: SubmissionVariant,
    integrationId?: string,
    requestSnapshot?: unknown,
  ): Promise<PublicationReservation> {
    const publication = await this.client.postizPublication.upsert({
      where: { idempotencyKey: publicationKey(variant.variantId) },
      create: {
        variantId: variant.variantId,
        idempotencyKey: publicationKey(variant.variantId),
        platform: variant.platform,
        ...(integrationId ? { postizIntegrationId: integrationId } : {}),
        ...(variant.scheduledAt ? { scheduledAt: variant.scheduledAt } : {}),
        ...(requestSnapshot === undefined ? {} : { requestSnapshot: jsonValue(requestSnapshot) }),
      },
      update: {
        ...(integrationId ? { postizIntegrationId: integrationId } : {}),
        ...(requestSnapshot === undefined ? {} : { requestSnapshot: jsonValue(requestSnapshot) }),
        lastError: null,
      },
      include: { uploads: true },
    });
    return {
      id: publication.id,
      status: publication.status,
      ...(publication.postizPostId ? { postizPostId: publication.postizPostId } : {}),
      uploads: publication.uploads.map((upload) => ({
        mediaAssetId: upload.mediaAssetId,
        postizMediaId: upload.postizMediaId,
        postizMediaPath: upload.postizMediaPath,
      })),
    };
  }

  async recordUpload(
    publicationId: string,
    mediaAssetId: string,
    media: PostizMedia,
  ): Promise<void> {
    await this.client.postizMediaUpload.upsert({
      where: { publicationId_mediaAssetId: { publicationId, mediaAssetId } },
      create: {
        publicationId,
        mediaAssetId,
        postizMediaId: media.id,
        postizMediaPath: media.path,
      },
      update: { postizMediaId: media.id, postizMediaPath: media.path },
    });
  }

  async recordSubmitted(
    publicationId: string,
    post: PostizPost,
    scheduledAt?: Date,
  ): Promise<void> {
    await this.client.$transaction(async (tx) => {
      const before = await tx.postizPublication.findUniqueOrThrow({ where: { id: publicationId } });
      const status = scheduledAt ? 'SCHEDULED' : 'SUBMITTED';
      const updated = await tx.postizPublication.update({
        where: { id: publicationId },
        data: {
          postizPostId: post.id,
          postizIntegrationId: post.integrationId,
          status,
          ...(scheduledAt ? { scheduledAt } : {}),
          lastError: null,
          lastSyncAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'postiz-submission-agent',
          action: 'POSTIZ_SUBMITTED',
          entityType: 'PostizPublication',
          entityId: publicationId,
          before: { status: before.status },
          after: { status: updated.status, postizPostId: updated.postizPostId },
        },
      });
    });
  }

  async recordFailure(publicationId: string, message: string, retryable: boolean): Promise<void> {
    await this.client.postizPublication.update({
      where: { id: publicationId },
      data: {
        status: retryable ? 'PENDING' : 'FAILED',
        lastError: message,
        lastSyncAt: new Date(),
      },
    });
  }

  async refreshContentStatus(contentId: string): Promise<void> {
    const content = await this.client.content.findUniqueOrThrow({
      where: { id: contentId },
      include: { variants: { include: { publications: true } } },
    });
    const publications = content.variants.flatMap((variant) => variant.publications);
    const allVariantsReserved = publications.length === content.variants.length;
    const status = publications.some((publication) => publication.status === 'FAILED')
      ? 'FAILED'
      : !allVariantsReserved || publications.some((publication) => publication.status === 'PENDING')
        ? 'POSTIZ_PENDING'
        : allVariantsReserved &&
            publications.length > 0 &&
            publications.every((publication) => publication.status === 'SCHEDULED')
          ? 'SCHEDULED'
          : publications.length > 0
            ? 'POSTIZ_SUBMITTED'
            : content.status;
    if (status !== content.status) {
      await this.client.content.update({ where: { id: contentId }, data: { status } });
    }
  }
}

export function resolveRuntimeMediaPath(
  storedPath: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const normalized = storedPath.replaceAll('\\', '/');
  const roots = [
    { marker: '/generated/', root: env.GENERATED_ROOT ?? './generated' },
    { marker: '/materials/', root: env.MEDIA_ROOT ?? './materials' },
  ];
  for (const { marker, root } of roots) {
    const markerIndex = normalized.lastIndexOf(marker);
    if (markerIndex === -1) continue;
    const runtimeRoot = resolve(root);
    const candidate = resolve(runtimeRoot, normalized.slice(markerIndex + marker.length));
    const fromRoot = relative(runtimeRoot, candidate);
    if (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`)) return candidate;
  }
  return storedPath;
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export function integrationIdsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): Partial<Record<Platform, string>> {
  const platforms: Platform[] = [
    'INSTAGRAM',
    'FACEBOOK',
    'LINKEDIN',
    'YOUTUBE',
    'X',
    'TIKTOK',
    'THREADS',
  ];
  return Object.fromEntries(
    platforms
      .map((platform) => [platform, env[`POSTIZ_${platform}_INTEGRATION_ID`]])
      .filter((entry): entry is [Platform, string] => Boolean(entry[1])),
  );
}
