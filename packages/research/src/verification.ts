import { isDiscoveryOnlySource, scoreSourceQuality } from './source-quality.js';
import type { RawResearchItem, VerifiedResearchItem } from './types.js';

const relevanceTerms = new Map<string, number>([
  ['artificial intelligence', 18],
  [' ai ', 12],
  ['agent', 14],
  ['education', 18],
  ['learning', 16],
  ['student', 12],
  ['university', 12],
  ['programming', 14],
  ['software', 12],
  ['engineer', 12],
  ['builder', 18],
  ['robot', 12],
  ['assessment', 14],
  ['open source', 10],
]);

export function canonicalizeResearchUrl(value: string): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Research URL must use HTTP(S)');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_') || ['fbclid', 'gclid'].includes(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  return url.toString();
}

export function score1122Relevance(title: string, summary: string): number {
  const text = ` ${title} ${summary} `.toLowerCase();
  let score = 15;
  for (const [term, points] of relevanceTerms) {
    if (text.includes(term)) score += points;
  }
  return Math.min(100, score);
}

export function verifyResearchItem(
  item: RawResearchItem,
  retrievedAt = new Date(),
  maximumAgeDays = Number(process.env.RESEARCH_MAX_AGE_DAYS ?? 30),
): VerifiedResearchItem {
  const url = canonicalizeResearchUrl(item.url);
  const sourceDomain = new URL(url).hostname.toLowerCase();
  const sourceQualityScore = scoreSourceQuality(url, item.isPrimarySource);
  const relevanceScore = score1122Relevance(item.title, item.summary);
  const discoveryOnly = isDiscoveryOnlySource(url);
  const futureDated = item.publishedAt
    ? item.publishedAt.getTime() > retrievedAt.getTime() + 24 * 60 * 60 * 1000
    : false;
  const tooOld = item.publishedAt
    ? item.publishedAt.getTime() < retrievedAt.getTime() - maximumAgeDays * 24 * 60 * 60 * 1000
    : false;
  const status =
    futureDated || tooOld
      ? 'REJECTED'
      : discoveryOnly || sourceQualityScore < 60
        ? 'DISCOVERED'
        : 'VERIFIED';
  return {
    title: item.title.trim(),
    url,
    sourceDomain,
    ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
    retrievedAt,
    summary: item.summary.trim(),
    category: item.category,
    sourceQualityScore,
    relevanceScore,
    status,
  };
}
