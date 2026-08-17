import { prisma, type Prisma, type PrismaClient } from '@1122/database';
import type { PostizAnalytics, PostizClient, PostizPost } from '@1122/postiz-client';
import { normalizePostizAnalytics, type NormalizedMetrics } from './normalization.js';

export interface PublicationForSync {
  id: string;
  contentId: string;
  postizPostId: string;
  postizIntegrationId?: string;
  status: 'SUBMITTED' | 'SCHEDULED' | 'PUBLISHED';
  scheduledAt?: Date;
  createdAt: Date;
}

export interface MetricsRepository {
  loadPublications(limit: number): Promise<PublicationForSync[]>;
  updatePublication(
    publication: PublicationForSync,
    state: 'SUBMITTED' | 'SCHEDULED' | 'PUBLISHED',
    post?: PostizPost,
  ): Promise<void>;
  storeMetrics(
    publicationId: string,
    raw: PostizAnalytics,
    normalized: NormalizedMetrics,
  ): Promise<void>;
  recordSyncError(publicationId: string, message: string): Promise<void>;
}

export interface MetricsSyncResult {
  considered: number;
  synchronized: number;
  published: number;
  metricSnapshots: number;
  failed: number;
}

export class MetricsSyncService {
  constructor(
    private readonly client: PostizClient,
    private readonly repository: MetricsRepository,
  ) {}

  async run(limit = 100): Promise<MetricsSyncResult> {
    const publications = await this.repository.loadPublications(limit);
    const result: MetricsSyncResult = {
      considered: publications.length,
      synchronized: 0,
      published: 0,
      metricSnapshots: 0,
      failed: 0,
    };
    for (const publication of publications) {
      try {
        const center = publication.scheduledAt ?? publication.createdAt;
        const post = await this.client.getPost(publication.postizPostId, {
          startDate: new Date(center.getTime() - 90 * 86_400_000).toISOString(),
          endDate: new Date(center.getTime() + 366 * 86_400_000).toISOString(),
        });
        if (!post) throw new Error('Postiz did not return the tracked post');
        const state = publicationState(post);
        await this.repository.updatePublication(publication, state, post);
        result.synchronized += 1;
        if (state === 'PUBLISHED') result.published += 1;

        const raw = await this.client.getAnalytics({ postId: publication.postizPostId, days: 30 });
        await this.repository.storeMetrics(publication.id, raw, normalizePostizAnalytics(raw));
        result.metricSnapshots += 1;
      } catch (error) {
        result.failed += 1;
        await this.repository.recordSyncError(
          publication.id,
          error instanceof Error ? error.message.slice(0, 2_000) : 'Unknown metrics sync failure',
        );
      }
    }
    return result;
  }
}

export function publicationState(post: PostizPost): 'SUBMITTED' | 'SCHEDULED' | 'PUBLISHED' {
  if (post.releaseURL) return 'PUBLISHED';
  if (post.publishDate && new Date(post.publishDate).getTime() > Date.now()) return 'SCHEDULED';
  return 'SUBMITTED';
}

export class PrismaMetricsRepository implements MetricsRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  async loadPublications(limit: number): Promise<PublicationForSync[]> {
    const rows = await this.client.postizPublication.findMany({
      where: {
        status: { in: ['SUBMITTED', 'SCHEDULED', 'PUBLISHED'] },
        postizPostId: { not: null },
      },
      include: { variant: { select: { contentId: true } } },
      orderBy: [{ lastSyncAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      contentId: row.variant.contentId,
      postizPostId: row.postizPostId!,
      ...(row.postizIntegrationId ? { postizIntegrationId: row.postizIntegrationId } : {}),
      status: row.status as PublicationForSync['status'],
      ...(row.scheduledAt ? { scheduledAt: row.scheduledAt } : {}),
      createdAt: row.createdAt,
    }));
  }

  async updatePublication(
    publication: PublicationForSync,
    state: 'SUBMITTED' | 'SCHEDULED' | 'PUBLISHED',
    post?: PostizPost,
  ): Promise<void> {
    await this.client.$transaction(async (tx) => {
      await tx.postizPublication.update({
        where: { id: publication.id },
        data: {
          status: state,
          lastSyncAt: new Date(),
          lastError: null,
          ...(state === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
          ...(post?.integrationId ? { postizIntegrationId: post.integrationId } : {}),
        },
      });
      const content = await tx.content.findUniqueOrThrow({
        where: { id: publication.contentId },
        include: { variants: { include: { publications: true } } },
      });
      const states = content.variants.flatMap((variant) =>
        variant.publications.map((item) => (item.id === publication.id ? state : item.status)),
      );
      const allVariantsReserved = states.length === content.variants.length;
      const contentStatus =
        allVariantsReserved && states.length > 0 && states.every((item) => item === 'PUBLISHED')
          ? 'PUBLISHED'
          : allVariantsReserved &&
              states.length > 0 &&
              states.every((item) => item === 'PUBLISHED' || item === 'SCHEDULED')
            ? 'SCHEDULED'
            : 'POSTIZ_SUBMITTED';
      await tx.content.update({
        where: { id: publication.contentId },
        data: { status: contentStatus },
      });
    });
  }

  async storeMetrics(
    publicationId: string,
    raw: PostizAnalytics,
    normalized: NormalizedMetrics,
  ): Promise<void> {
    await this.client.metricSnapshot.create({
      data: {
        publicationId,
        rawData: jsonValue(raw),
        ...(normalized.impressions === undefined ? {} : { impressions: normalized.impressions }),
        ...(normalized.reach === undefined ? {} : { reach: normalized.reach }),
        ...(normalized.views === undefined ? {} : { views: normalized.views }),
        ...(normalized.likes === undefined ? {} : { likes: normalized.likes }),
        ...(normalized.comments === undefined ? {} : { comments: normalized.comments }),
        ...(normalized.shares === undefined ? {} : { shares: normalized.shares }),
        ...(normalized.saves === undefined ? {} : { saves: normalized.saves }),
        ...(normalized.watchTimeMs === undefined ? {} : { watchTimeMs: normalized.watchTimeMs }),
        ...(normalized.completionRate === undefined
          ? {}
          : { completionRate: normalized.completionRate }),
        ...(normalized.clicks === undefined ? {} : { clicks: normalized.clicks }),
        ...(normalized.followers === undefined ? {} : { followers: normalized.followers }),
      },
    });
  }

  async recordSyncError(publicationId: string, message: string): Promise<void> {
    await this.client.postizPublication.update({
      where: { id: publicationId },
      data: { lastError: message, lastSyncAt: new Date() },
    });
  }
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
