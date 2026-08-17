import type { PostizAnalytics } from '@1122/postiz-client';

export interface NormalizedMetrics {
  impressions?: number;
  reach?: number;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  watchTimeMs?: number;
  completionRate?: number;
  clicks?: number;
  followers?: number;
}

const metricMap: Record<string, keyof NormalizedMetrics> = {
  impressions: 'impressions',
  reach: 'reach',
  views: 'views',
  likes: 'likes',
  comments: 'comments',
  shares: 'shares',
  saves: 'saves',
  'watch time': 'watchTimeMs',
  'watch time ms': 'watchTimeMs',
  completion: 'completionRate',
  'completion rate': 'completionRate',
  clicks: 'clicks',
  followers: 'followers',
};

export function normalizePostizAnalytics(series: PostizAnalytics): NormalizedMetrics {
  const result: NormalizedMetrics = {};
  for (const item of series) {
    const key = metricMap[item.label.trim().toLowerCase()];
    const latest = item.data.at(-1);
    if (!key || !latest) continue;
    const value = Number(latest.total);
    if (Number.isFinite(value)) result[key] = value;
  }
  return result;
}

export function insightConfidence(sampleSize: number): number {
  if (sampleSize <= 1) return 10;
  if (sampleSize < 5) return 30;
  if (sampleSize < 15) return 55;
  if (sampleSize < 30) return 75;
  return 90;
}
