import { prisma } from '@1122/database';
import { targetPlatformsForSource, type ContentPillar } from '@1122/shared';
import { loadInternalContentSeeds } from './content-seeds.js';
import type { DailyPlanDraft, DailyPlanRepository, PlanningCandidate } from './types.js';

export class PrismaDailyPlanRepository implements DailyPlanRepository {
  async loadCandidates(planDate: Date): Promise<PlanningCandidate[]> {
    const recent = new Date(planDate.getTime() - 90 * 24 * 60 * 60 * 1000);
    const nextPlanDate = new Date(planDate.getTime() + 24 * 60 * 60 * 1000);
    const usedReferences = new Set(
      (
        await prisma.content.findMany({
          where: { createdAt: { gte: recent }, sourceReference: { not: null } },
          select: { sourceReference: true },
        })
      ).flatMap((item) => (item.sourceReference ? [item.sourceReference] : [])),
    );
    const [trends, videos, images, campaigns, insights, pillarSetting, internalSeeds] =
      await Promise.all([
        prisma.trend.findMany({
          where: { totalScore: { gte: 65 }, usedAt: null },
          orderBy: [{ totalScore: 'desc' }, { createdAt: 'desc' }],
          take: 20,
        }),
        prisma.videoSource.findMany({
          where: { status: 'READY', summary: { not: null } },
          orderBy: { processedAt: 'desc' },
          take: 20,
        }),
        prisma.mediaAsset.findMany({
          where: { kind: 'IMAGE_ORIGINAL', isOriginal: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        prisma.campaign.findMany({
          where: { status: 'ACTIVE', startsAt: { lt: nextPlanDate }, endsAt: { gte: planDate } },
          orderBy: { priority: 'asc' },
        }),
        prisma.marketingInsight.findMany({
          where: {
            confidence: { gte: 55 },
            OR: [{ validUntil: null }, { validUntil: { gte: planDate } }],
          },
          orderBy: { confidence: 'desc' },
          take: 50,
        }),
        prisma.setting.findUnique({ where: { key: 'content_pillars' } }),
        loadInternalContentSeeds(),
      ]);
    const candidates: PlanningCandidate[] = [];
    const featuredCampaignId = featuredCampaignForDate(campaigns, planDate)?.id;
    for (const trend of trends) {
      const sourceReference = `trend:${trend.id}`;
      if (usedReferences.has(sourceReference)) continue;
      candidates.push({
        id: sourceReference,
        sourceType: 'RESEARCH',
        sourceReference,
        coreIdea: `${trend.angle} Source development: ${trend.title}`,
        pillar: inferPillar(`${trend.title} ${trend.summary}`),
        objective: 'EDUCATE',
        score: trend.totalScore,
        authenticMedia: false,
      });
    }
    for (const video of videos) {
      const sourceReference = `video:${video.id}`;
      if (usedReferences.has(sourceReference) || !video.summary) continue;
      const summary = video.summary;
      const match = trends
        .map((trend) => ({
          reference: `trend:${trend.id}`,
          score: mediaRelevance(`${trend.title} ${trend.summary} ${trend.angle}`, summary),
        }))
        .sort((left, right) => right.score - left.score)[0];
      candidates.push({
        id: sourceReference,
        sourceType: 'VIDEO',
        sourceReference,
        coreIdea: summary,
        pillar: '1122',
        objective: 'BUILD_TRUST',
        score: Math.max(65, 65 + Math.round((match?.score ?? 0) * 35)),
        authenticMedia: true,
        ...(match && match.score >= 0.1
          ? {
              relatedTrendReference: match.reference,
              mediaMatchScore: Math.round(match.score * 100),
            }
          : {}),
      });
    }
    for (const image of images) {
      const sourceReference = `image:${image.id}`;
      if (usedReferences.has(sourceReference)) continue;
      const filename = image.path.split('/').at(-1) ?? '1122 source image';
      const match = trends
        .map((trend) => ({
          reference: `trend:${trend.id}`,
          score: mediaRelevance(`${trend.title} ${trend.summary} ${trend.angle}`, filename),
        }))
        .sort((left, right) => right.score - left.score)[0];
      candidates.push({
        id: sourceReference,
        sourceType: 'IMAGE',
        sourceReference,
        coreIdea: `Use authentic 1122 image ${filename} to communicate a specific builder or learning idea.`,
        pillar: '1122',
        objective: 'BUILD_TRUST',
        score: Math.max(68, 68 + Math.round((match?.score ?? 0) * 30)),
        authenticMedia: true,
        ...(match && match.score >= 0.1
          ? {
              relatedTrendReference: match.reference,
              mediaMatchScore: Math.round(match.score * 100),
            }
          : {}),
      });
    }
    for (const campaign of campaigns) {
      const sourceReference = `campaign:${campaign.id}:${planDate.toISOString().slice(0, 10)}`;
      if (usedReferences.has(sourceReference)) continue;
      candidates.push({
        id: sourceReference,
        sourceType: 'CAMPAIGN',
        sourceReference,
        coreIdea: `${campaign.name}: ${campaign.objective}. ${campaign.callToAction}`,
        pillar: '1122',
        objective: campaign.objective,
        score: campaign.id === featuredCampaignId ? 90 : campaignPriorityScore(campaign.priority),
        authenticMedia: false,
        campaignId: campaign.id,
        campaignPostsPerDay: campaign.postsPerDay,
        campaignPostingTimes: campaign.postingTimes,
      });
    }
    for (const seed of internalSeeds) {
      const sourceReference = `context:${seed.id}`;
      if (usedReferences.has(sourceReference)) continue;
      candidates.push({
        id: sourceReference,
        sourceType: 'ORIGINAL',
        sourceReference,
        coreIdea: seed.coreIdea,
        pillar: seed.pillar,
        objective: seed.objective,
        score: seed.score,
        authenticMedia: false,
      });
    }
    const enabled = configuredPillars(pillarSetting?.value);
    return applyPerformanceInsights(
      candidates.filter((candidate) => enabled.has(candidate.pillar)),
      insights,
    );
  }

  async createIfAbsent(
    draft: DailyPlanDraft,
  ): Promise<{ id: string; created: boolean; contentIds: string[] }> {
    const existing = await prisma.dailyPlan.findUnique({
      where: { planDate: draft.planDate },
      include: { slots: true },
    });
    if (existing && existing.slots.some((slot) => slot.contentId)) {
      return {
        id: existing.id,
        created: false,
        contentIds: existing.slots.flatMap((slot) => (slot.contentId ? [slot.contentId] : [])),
      };
    }
    const channelSetting = await prisma.setting.findUnique({ where: { key: 'content_channels' } });
    const result = await prisma.$transaction(async (tx) => {
      const campaignId = draft.slots.find((slot) => slot.candidate?.campaignId)?.candidate
        ?.campaignId;
      const created = existing
        ? await tx.dailyPlan.update({
            where: { id: existing.id },
            data: {
              target: draft.target,
              status: 'READY',
              campaignId: campaignId ?? null,
              slots: { deleteMany: {} },
            },
          })
        : await tx.dailyPlan.create({
            data: {
              planDate: draft.planDate,
              target: draft.target,
              status: 'READY',
              ...(campaignId ? { campaignId } : {}),
            },
          });
      const contentIds: string[] = [];
      for (const slot of draft.slots) {
        let contentId: string | undefined;
        if (slot.candidate) {
          const content = await tx.content.create({
            data: {
              contentType: slot.candidate.sourceType === 'VIDEO' ? 'VIDEO_SHORT' : 'TEXT',
              pillar: slot.candidate.pillar,
              objective: slot.candidate.objective,
              sourceType: slot.candidate.sourceType,
              targetPlatforms: targetPlatformsForSource(
                channelSetting?.value,
                slot.candidate.sourceType,
              ),
              sourceReference: slot.candidate.sourceReference,
              coreIdea: slot.candidate.coreIdea,
              status: 'IDEA',
            },
          });
          contentId = content.id;
          contentIds.push(content.id);
          if (slot.candidate.sourceType === 'RESEARCH') {
            const trendId = slot.candidate.sourceReference.replace(/^trend:/, '');
            await tx.trend.update({ where: { id: trendId }, data: { usedAt: new Date() } });
          }
        }
        await tx.dailyPlanSlot.create({
          data: {
            dailyPlanId: created.id,
            position: slot.position,
            purpose: slot.purpose,
            status: slot.status,
            ...(contentId ? { contentId } : {}),
            ...(slot.skipReason ? { skipReason: slot.skipReason } : {}),
          },
        });
      }
      return { plan: created, contentIds };
    });
    return { id: result.plan.id, created: !existing, contentIds: result.contentIds };
  }
}

export function featuredCampaignForDate<T extends { id: string; priority: string }>(
  campaigns: T[],
  planDate: Date,
): T | undefined {
  const ranked = [...campaigns].sort(
    (left, right) =>
      campaignPriorityScore(right.priority) - campaignPriorityScore(left.priority) ||
      left.id.localeCompare(right.id),
  );
  if (ranked.length < 2) return ranked[0];
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: process.env.MARKETING_TIMEZONE ?? 'Asia/Dubai',
    weekday: 'short',
  }).format(planDate);
  const supportingDay = weekday === 'Wed' || weekday === 'Sun';
  return supportingDay ? ranked[1] : ranked[0];
}

function campaignPriorityScore(priority: string): number {
  if (priority === 'HIGH') return 85;
  if (priority === 'MEDIUM') return 72;
  return 65;
}

function configuredPillars(value: unknown): Set<ContentPillar> {
  const defaults: ContentPillar[] = [
    'AI_EDUCATION',
    'BUILDERS',
    'LEARNING',
    '1122',
    'TECHNOLOGY',
    'QUESTIONS',
    'COMMUNITY',
    'BEHIND_THE_SCENES',
  ];
  if (!Array.isArray(value)) return new Set(defaults);
  const configured = value.flatMap((item): ContentPillar[] => {
    if (typeof item === 'string') return [item === 'ONE_ONE_TWO_TWO' ? '1122' : item];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const definition = item as Record<string, unknown>;
    return typeof definition.id === 'string' && definition.enabled !== false ? [definition.id] : [];
  });
  return new Set(configured.length ? configured : defaults);
}

export function applyPerformanceInsights(
  candidates: PlanningCandidate[],
  insights: Array<{ type: string; confidence: number; evidence: unknown }>,
): PlanningCandidate[] {
  return candidates.map((candidate) => {
    let adjustment = 0;
    for (const insight of insights) {
      if (insight.confidence < 55 || !isEvidence(insight.evidence)) continue;
      const key = insight.evidence.key === 'ONE_ONE_TWO_TWO' ? '1122' : insight.evidence.key;
      const matchesTopic = insight.type === 'TOPIC' && key === candidate.pillar;
      const matchesCampaign =
        insight.type === 'CAMPAIGN' &&
        candidate.sourceType === 'CAMPAIGN' &&
        candidate.coreIdea.toLowerCase().includes(key.toLowerCase());
      if (!matchesTopic && !matchesCampaign) continue;
      adjustment += Math.max(-10, Math.min(10, Math.round(insight.evidence.liftPercent / 5)));
    }
    return { ...candidate, score: Math.max(0, Math.min(100, candidate.score + adjustment)) };
  });
}

function isEvidence(value: unknown): value is { key: string; liftPercent: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { key?: unknown }).key === 'string' &&
    typeof (value as { liftPercent?: unknown }).liftPercent === 'number'
  );
}

export function mediaRelevance(topic: string, mediaSummary: string): number {
  const topicTokens = tokens(topic);
  const mediaTokens = tokens(mediaSummary);
  if (topicTokens.size === 0 || mediaTokens.size === 0) return 0;
  let overlap = 0;
  for (const token of topicTokens) if (mediaTokens.has(token)) overlap += 1;
  return overlap / Math.min(topicTokens.size, mediaTokens.size);
}

function tokens(value: string): Set<string> {
  const stopwords = new Set([
    'about',
    'after',
    'before',
    'from',
    'into',
    'that',
    'their',
    'this',
    'with',
  ]);
  return new Set(
    value
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 3 && !stopwords.has(token)),
  );
}

function inferPillar(text: string): ContentPillar {
  const normalized = text.toLowerCase();
  if (normalized.includes('education') || normalized.includes('student')) return 'AI_EDUCATION';
  if (normalized.includes('software') || normalized.includes('technology')) return 'TECHNOLOGY';
  if (normalized.includes('builder') || normalized.includes('engineer')) return 'BUILDERS';
  return 'LEARNING';
}
