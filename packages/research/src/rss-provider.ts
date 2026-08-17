import { XMLParser } from 'fast-xml-parser';
import type { RawResearchItem, ResearchProvider, ResearchSourceConfig } from './types.js';

export interface RssResearchProviderOptions {
  sources: ResearchSourceConfig[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxItemsPerSource?: number;
}

export class RssResearchProvider implements ResearchProvider {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxItemsPerSource: number;
  private readonly parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  constructor(private readonly options: RssResearchProviderOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    const maxItemsPerSource =
      options.maxItemsPerSource ?? Number(process.env.RESEARCH_MAX_ITEMS_PER_SOURCE ?? 50);
    if (!Number.isInteger(maxItemsPerSource) || maxItemsPerSource < 1) {
      throw new Error('RESEARCH_MAX_ITEMS_PER_SOURCE must be a positive integer');
    }
    this.maxItemsPerSource = maxItemsPerSource;
  }

  async retrieve(): Promise<RawResearchItem[]> {
    const settled = await Promise.allSettled(
      this.options.sources.map(async (source) => this.retrieveSource(source)),
    );
    const items: RawResearchItem[] = [];
    const failures: Error[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') items.push(...result.value);
      else
        failures.push(
          result.reason instanceof Error ? result.reason : new Error(String(result.reason)),
        );
    }
    if (!items.length && failures.length) {
      throw new AggregateError(failures, 'Every configured research feed failed');
    }
    return items;
  }

  private async retrieveSource(source: ResearchSourceConfig): Promise<RawResearchItem[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(source.url, {
        signal: controller.signal,
        headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
      });
      if (!response.ok) throw new Error(`${source.name} returned HTTP ${response.status}`);
      const parsed = this.parser.parse(await response.text()) as Record<string, any>;
      const entries = asArray(parsed.rss?.channel?.item ?? parsed.feed?.entry ?? []).slice(
        0,
        this.maxItemsPerSource,
      );
      return entries.flatMap((entry): RawResearchItem[] => {
        const title = textValue(entry.title);
        const url = linkValue(entry.link);
        const summary = cleanText(
          textValue(
            entry.description ?? entry.summary ?? entry.content ?? entry['content:encoded'],
          ),
        );
        if (!title || !url || !summary) return [];
        const publishedAt = parseDate(
          textValue(entry.pubDate ?? entry.published ?? entry.updated ?? entry['dc:date']),
        );
        return [
          {
            title: cleanText(title),
            url,
            summary,
            category: source.category,
            ...(publishedAt ? { publishedAt } : {}),
            sourceName: source.name,
            isPrimarySource: source.primary,
          },
        ];
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function asArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function textValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (!value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  return textValue(record['#text'] ?? record['__cdata'] ?? record.href ?? '');
}

function linkValue(value: unknown): string {
  if (Array.isArray(value)) {
    const alternate = value.find(
      (item) =>
        item && typeof item === 'object' && (item as Record<string, unknown>)['@_rel'] !== 'self',
    );
    return linkValue(alternate ?? value[0]);
  }
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  return textValue(record['@_href'] ?? record.href ?? record['#text'] ?? '');
}

function parseDate(value: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? undefined : date;
}

function cleanText(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
