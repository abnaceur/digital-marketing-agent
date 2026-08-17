import { createHash } from 'node:crypto';
import { scoreTrend } from '@1122/shared';

export interface TrendResearchItem {
  id: string;
  title: string;
  summary: string;
  category: string;
  sourceQualityScore: number;
  relevanceScore: number;
  publishedAt?: Date;
  retrievedAt: Date;
}

export interface RankedTrend {
  fingerprint: string;
  title: string;
  summary: string;
  angle: string;
  researchItemIds: string[];
  relevanceTo1122: number;
  originalityOpportunity: number;
  educationalValue: number;
  freshness: number;
  audienceInterest: number;
  saturation: number;
  totalScore: number;
}

export interface TrendRepository {
  listVerifiedSince(since: Date): Promise<TrendResearchItem[]>;
  upsert(trend: RankedTrend): Promise<{ id: string; created: boolean }>;
}

const stopWords = new Set([
  'about',
  'after',
  'again',
  'from',
  'into',
  'that',
  'their',
  'this',
  'with',
  'will',
  'have',
  'using',
  'what',
  'when',
  'where',
  'which',
]);

export class TrendAnalysisService {
  constructor(
    private readonly repository: TrendRepository,
    private readonly minimumScore = 65,
  ) {}

  async run(now = new Date(), lookbackDays = 3) {
    const since = new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000);
    const items = await this.repository.listVerifiedSince(since);
    const groups = groupSimilarResearch(items);
    const ranked = groups
      .map((group) => rankGroup(group, now))
      .filter((trend) => trend.totalScore >= this.minimumScore)
      .sort((left, right) => right.totalScore - left.totalScore);
    let created = 0;
    let updated = 0;
    const ids: string[] = [];
    for (const trend of ranked) {
      const stored = await this.repository.upsert(trend);
      ids.push(stored.id);
      if (stored.created) created += 1;
      else updated += 1;
    }
    return {
      considered: items.length,
      qualified: ranked.length,
      created,
      updated,
      ids,
      trends: ranked,
    };
  }
}

export function groupSimilarResearch(items: TrendResearchItem[]): TrendResearchItem[][] {
  const groups: TrendResearchItem[][] = [];
  for (const item of items) {
    const tokens = titleTokens(item.title);
    const group = groups.find(
      (candidate) => jaccard(tokens, titleTokens(candidate[0]!.title)) >= 0.45,
    );
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

function rankGroup(group: TrendResearchItem[], now: Date): RankedTrend {
  const primary = [...group].sort(
    (left, right) => right.sourceQualityScore - left.sourceQualityScore,
  )[0]!;
  const relevanceTo1122 = average(group.map((item) => item.relevanceScore));
  const freshness = Math.max(
    0,
    100 -
      Math.round(
        (now.getTime() -
          Math.max(...group.map((item) => (item.publishedAt ?? item.retrievedAt).getTime()))) /
          (60 * 60 * 1000) /
          2,
      ),
  );
  const saturation = Math.min(100, Math.max(0, (group.length - 1) * 20));
  const originalityOpportunity = Math.max(20, 90 - Math.round(saturation * 0.6));
  const educationalValue = Math.min(
    100,
    Math.round(relevanceTo1122 * 0.7 + average(group.map((item) => item.sourceQualityScore)) * 0.3),
  );
  const audienceInterest = Math.min(100, Math.round(relevanceTo1122 * 0.85 + 10));
  const totalScore = scoreTrend({
    relevanceTo1122,
    originalityOpportunity,
    educationalValue,
    freshness,
    audienceInterest,
    saturation,
  });
  const researchItemIds = group.map((item) => item.id).sort();
  return {
    fingerprint: createHash('sha256').update(researchItemIds.join(':')).digest('hex'),
    title: primary.title,
    summary: primary.summary,
    angle: angleFor(primary.category),
    researchItemIds,
    relevanceTo1122,
    originalityOpportunity,
    educationalValue,
    freshness,
    audienceInterest,
    saturation,
    totalScore,
  };
}

function angleFor(category: string): string {
  const normalized = category.toUpperCase();
  if (normalized.includes('AI') && normalized.includes('EDUCATION')) {
    return 'Examine what this changes for people learning to build with AI, including the judgment it now requires.';
  }
  if (normalized.includes('TECH')) {
    return 'Translate the development into a concrete consequence for builders rather than reporting the announcement.';
  }
  return 'Identify the specific practice, question, or builder behavior 1122 can add to this development.';
}

function titleTokens(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length >= 4 && !stopWords.has(token)),
  );
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  const intersection = [...left].filter((token) => right.has(token)).length;
  return intersection / new Set([...left, ...right]).size;
}

function average(values: number[]): number {
  return Math.round(values.reduce((total, value) => total + value, 0) / Math.max(1, values.length));
}
