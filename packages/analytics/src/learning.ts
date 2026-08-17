import { prisma, type InsightType, type Prisma, type PrismaClient } from '@1122/database';
import { insightConfidence, type NormalizedMetrics } from './normalization.js';

export interface PerformanceSample {
  publicationId: string;
  pillar: string;
  format: string;
  platform: string;
  hook: string;
  publishingHour: number;
  campaign?: string;
  metrics: NormalizedMetrics;
}

export interface LearnedInsight {
  type: 'TOPIC' | 'FORMAT' | 'PLATFORM' | 'TIMING' | 'HOOK' | 'CAMPAIGN';
  statement: string;
  confidence: number;
  sampleSize: number;
  evidence: {
    dimension: string;
    key: string;
    averageScore: number;
    baselineScore: number;
    liftPercent: number;
  };
}

export interface PerformanceLearningRepository {
  loadSamples(since: Date, limit: number): Promise<PerformanceSample[]>;
  replaceInsights(insights: LearnedInsight[], now: Date): Promise<void>;
}

export class PerformanceLearningService {
  constructor(
    private readonly repository: PerformanceLearningRepository,
    private readonly minimumSampleSize = 5,
  ) {}

  async run(now = new Date()): Promise<{ samples: number; insights: number }> {
    const since = new Date(now.getTime() - 90 * 86_400_000);
    const samples = await this.repository.loadSamples(since, 1_000);
    const insights = deriveInsights(samples, this.minimumSampleSize);
    await this.repository.replaceInsights(insights, now);
    return { samples: samples.length, insights: insights.length };
  }
}

export function deriveInsights(
  samples: PerformanceSample[],
  minimumSampleSize = 5,
): LearnedInsight[] {
  if (samples.length < minimumSampleSize) return [];
  const baselineScore = average(samples.map(performanceScore));
  const dimensions: Array<{
    type: LearnedInsight['type'];
    name: string;
    key: (sample: PerformanceSample) => string | undefined;
  }> = [
    { type: 'TOPIC', name: 'pillar', key: (sample) => sample.pillar },
    { type: 'FORMAT', name: 'format', key: (sample) => sample.format },
    { type: 'PLATFORM', name: 'platform', key: (sample) => sample.platform },
    { type: 'TIMING', name: 'publishing hour', key: (sample) => String(sample.publishingHour) },
    { type: 'HOOK', name: 'hook style', key: (sample) => hookStyle(sample.hook) },
    { type: 'CAMPAIGN', name: 'campaign', key: (sample) => sample.campaign },
  ];
  const insights: LearnedInsight[] = [];
  for (const dimension of dimensions) {
    const groups = new Map<string, PerformanceSample[]>();
    for (const sample of samples) {
      const key = dimension.key(sample);
      if (!key) continue;
      groups.set(key, [...(groups.get(key) ?? []), sample]);
    }
    for (const [key, group] of groups) {
      if (group.length < minimumSampleSize) continue;
      const averageScore = average(group.map(performanceScore));
      const liftPercent =
        baselineScore === 0
          ? 0
          : Math.round(((averageScore - baselineScore) / baselineScore) * 100);
      insights.push({
        type: dimension.type,
        statement: `${dimension.name} ${key} has ${liftPercent >= 0 ? '+' : ''}${liftPercent}% normalized performance across ${group.length} posts.`,
        confidence: insightConfidence(group.length),
        sampleSize: group.length,
        evidence: {
          dimension: dimension.name,
          key,
          averageScore: round(averageScore),
          baselineScore: round(baselineScore),
          liftPercent,
        },
      });
    }
  }
  return insights.sort(
    (left, right) =>
      right.confidence - left.confidence || right.evidence.liftPercent - left.evidence.liftPercent,
  );
}

export function performanceScore(sample: PerformanceSample): number {
  const metrics = sample.metrics;
  const denominator = metrics.impressions ?? metrics.reach ?? metrics.views ?? 0;
  const engagement =
    (metrics.likes ?? 0) +
    (metrics.comments ?? 0) * 2 +
    (metrics.shares ?? 0) * 3 +
    (metrics.saves ?? 0) * 3 +
    (metrics.clicks ?? 0) * 4;
  const engagementRate = denominator > 0 ? (engagement / denominator) * 100 : 0;
  const completion = metrics.completionRate ?? 0;
  return engagementRate * 0.7 + completion * 0.3;
}

export function hookStyle(hook: string): string {
  const value = hook.trim();
  if (value.includes('?')) return 'QUESTION';
  if (/\d/u.test(value)) return 'NUMBER';
  if (/^how\s+to\b/iu.test(value)) return 'HOW_TO';
  if (value.length <= 90) return 'DIRECT_CLAIM';
  return 'LONG_OPENING';
}

export class PrismaPerformanceLearningRepository implements PerformanceLearningRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  async loadSamples(since: Date, limit: number): Promise<PerformanceSample[]> {
    const publications = await this.client.postizPublication.findMany({
      where: { status: 'PUBLISHED', publishedAt: { gte: since }, metrics: { some: {} } },
      include: {
        metrics: { orderBy: { capturedAt: 'desc' }, take: 1 },
        variant: {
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
        },
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });
    return publications.flatMap((publication) => {
      const snapshot = publication.metrics[0];
      if (!snapshot) return [];
      const variant = publication.variant;
      const hook =
        variant.caption ?? variant.description ?? variant.title ?? variant.content.coreIdea;
      return [
        {
          publicationId: publication.id,
          pillar: variant.content.pillar,
          format: variant.format,
          platform: variant.platform,
          hook: hook.split(/\n/u)[0] ?? hook,
          publishingHour: (
            publication.publishedAt ??
            publication.scheduledAt ??
            publication.createdAt
          ).getUTCHours(),
          ...(variant.content.dailyPlanSlots[0]?.dailyPlan.campaign?.name
            ? { campaign: variant.content.dailyPlanSlots[0].dailyPlan.campaign.name }
            : {}),
          metrics: {
            ...(snapshot.impressions === null ? {} : { impressions: snapshot.impressions }),
            ...(snapshot.reach === null ? {} : { reach: snapshot.reach }),
            ...(snapshot.views === null ? {} : { views: snapshot.views }),
            ...(snapshot.likes === null ? {} : { likes: snapshot.likes }),
            ...(snapshot.comments === null ? {} : { comments: snapshot.comments }),
            ...(snapshot.shares === null ? {} : { shares: snapshot.shares }),
            ...(snapshot.saves === null ? {} : { saves: snapshot.saves }),
            ...(snapshot.watchTimeMs === null ? {} : { watchTimeMs: snapshot.watchTimeMs }),
            ...(snapshot.completionRate === null
              ? {}
              : { completionRate: snapshot.completionRate }),
            ...(snapshot.clicks === null ? {} : { clicks: snapshot.clicks }),
            ...(snapshot.followers === null ? {} : { followers: snapshot.followers }),
          },
        },
      ];
    });
  }

  async replaceInsights(insights: LearnedInsight[], now: Date): Promise<void> {
    await this.client.$transaction(async (tx) => {
      await tx.marketingInsight.updateMany({
        where: { validUntil: null },
        data: { validUntil: now },
      });
      for (const insight of insights) {
        await tx.marketingInsight.create({
          data: {
            type: insight.type as InsightType,
            statement: insight.statement,
            confidence: insight.confidence,
            sampleSize: insight.sampleSize,
            validFrom: now,
            evidence: jsonValue(insight.evidence),
          },
        });
      }
    });
  }
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
