export interface PerformanceMetrics {
  impressions?: number | null;
  reach?: number | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  clicks?: number | null;
  completionRate?: number | null;
}

export interface PerformancePublication {
  id: string;
  title: string;
  platform: string;
  format: string;
  pillar: string;
  publishedAt: Date;
  capturedAt?: Date | undefined;
  metrics?: PerformanceMetrics | undefined;
}

interface Totals {
  publications: number;
  measured: number;
  exposure: number;
  engagement: number;
  meaningfulActions: number;
  clicks: number;
  engagementRate: number;
  averageCompletionRate: number | null;
}

export interface PerformanceBreakdown extends Totals {
  key: string;
}

export function buildPerformanceDashboard(
  publications: PerformancePublication[],
  now = new Date(),
) {
  const currentStart = new Date(now.getTime() - 30 * 86_400_000);
  const previousStart = new Date(now.getTime() - 60 * 86_400_000);
  const measured = publications.filter((publication) => publication.metrics);
  const overview = totals(publications);
  const current = totals(
    publications.filter((publication) => publication.publishedAt >= currentStart),
  );
  const previous = totals(
    publications.filter(
      (publication) =>
        publication.publishedAt >= previousStart && publication.publishedAt < currentStart,
    ),
  );
  const latestCapture = measured.reduce<Date | undefined>((latest, publication) => {
    if (!publication.capturedAt) return latest;
    return !latest || publication.capturedAt > latest ? publication.capturedAt : latest;
  }, undefined);

  return {
    window: {
      days: 90,
      since: new Date(now.getTime() - 90 * 86_400_000),
      until: now,
    },
    overview: {
      ...overview,
      coveragePercent:
        overview.publications === 0
          ? 0
          : Math.round((overview.measured / overview.publications) * 100),
      lastCapturedAt: latestCapture ?? null,
    },
    comparison: {
      current,
      previous,
      exposureChangePercent: percentChange(current.exposure, previous.exposure),
      engagementRateChange: round(current.engagementRate - previous.engagementRate),
      meaningfulActionsChangePercent: percentChange(
        current.meaningfulActions,
        previous.meaningfulActions,
      ),
    },
    breakdowns: {
      platform: breakdown(measured, (publication) => publication.platform),
      format: breakdown(measured, (publication) => publication.format),
      pillar: breakdown(measured, (publication) => publication.pillar),
    },
    weeklyTrend: weeklyTrend(publications, now, 6),
    topPosts: measured
      .map((publication) => ({
        id: publication.id,
        title: publication.title,
        platform: publication.platform,
        format: publication.format,
        pillar: publication.pillar,
        publishedAt: publication.publishedAt,
        ...totals([publication]),
        performanceScore: performanceScore(publication.metrics),
      }))
      .sort(
        (left, right) =>
          right.performanceScore - left.performanceScore || right.exposure - left.exposure,
      )
      .slice(0, 8),
    metricAvailability: metricAvailability(measured),
  };
}

function totals(publications: PerformancePublication[]): Totals {
  let exposure = 0;
  let engagement = 0;
  let meaningfulActions = 0;
  let clicks = 0;
  const completionRates: number[] = [];
  for (const publication of publications) {
    const metrics = publication.metrics;
    if (!metrics) continue;
    const likes = positive(metrics.likes);
    const comments = positive(metrics.comments);
    const shares = positive(metrics.shares);
    const saves = positive(metrics.saves);
    const clickCount = positive(metrics.clicks);
    exposure += publicationExposure(metrics);
    engagement += likes + comments + shares + saves;
    meaningfulActions += shares + saves + clickCount;
    clicks += clickCount;
    if (finite(metrics.completionRate)) completionRates.push(Number(metrics.completionRate));
  }
  return {
    publications: publications.length,
    measured: publications.filter((publication) => publication.metrics).length,
    exposure,
    engagement,
    meaningfulActions,
    clicks,
    engagementRate: exposure > 0 ? round((engagement / exposure) * 100) : 0,
    averageCompletionRate:
      completionRates.length > 0
        ? round(completionRates.reduce((sum, value) => sum + value, 0) / completionRates.length)
        : null,
  };
}

function breakdown(
  publications: PerformancePublication[],
  keyFor: (publication: PerformancePublication) => string,
): PerformanceBreakdown[] {
  const groups = new Map<string, PerformancePublication[]>();
  for (const publication of publications) {
    const key = keyFor(publication) || 'UNKNOWN';
    groups.set(key, [...(groups.get(key) ?? []), publication]);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({ key, ...totals(group) }))
    .sort(
      (left, right) => right.engagementRate - left.engagementRate || right.exposure - left.exposure,
    );
}

function weeklyTrend(publications: PerformancePublication[], now: Date, weeks: number) {
  const currentWeek = startOfUtcWeek(now);
  return Array.from({ length: weeks }, (_, index) => {
    const start = new Date(currentWeek.getTime() - (weeks - index - 1) * 7 * 86_400_000);
    const end = new Date(start.getTime() + 7 * 86_400_000);
    const values = totals(
      publications.filter(
        (publication) => publication.publishedAt >= start && publication.publishedAt < end,
      ),
    );
    return { start, end, ...values };
  });
}

function metricAvailability(publications: PerformancePublication[]) {
  const keys = [
    'impressions',
    'reach',
    'views',
    'likes',
    'comments',
    'shares',
    'saves',
    'clicks',
    'completionRate',
  ] as const;
  return Object.fromEntries(
    keys.map((key) => [
      key,
      publications.filter((publication) => finite(publication.metrics?.[key])).length,
    ]),
  );
}

function performanceScore(metrics?: PerformanceMetrics): number {
  if (!metrics) return 0;
  const denominator = publicationExposure(metrics);
  const engagement =
    positive(metrics.likes) +
    positive(metrics.comments) * 2 +
    positive(metrics.shares) * 3 +
    positive(metrics.saves) * 3 +
    positive(metrics.clicks) * 4;
  const engagementRate = denominator > 0 ? (engagement / denominator) * 100 : 0;
  return round(engagementRate * 0.7 + positive(metrics.completionRate) * 0.3);
}

function publicationExposure(metrics: PerformanceMetrics): number {
  return positive(metrics.impressions ?? metrics.reach ?? metrics.views);
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function startOfUtcWeek(value: Date): Date {
  const date = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - (day === 0 ? 6 : day - 1));
  return date;
}

function positive(value: number | null | undefined): number {
  return finite(value) ? Math.max(0, Number(value)) : 0;
}

function finite(value: number | null | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
