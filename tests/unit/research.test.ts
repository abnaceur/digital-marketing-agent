import { describe, expect, it, vi } from 'vitest';
import { DailyResearchService } from '../../packages/research/src/daily-research.js';
import { RssResearchProvider } from '../../packages/research/src/rss-provider.js';
import type {
  ResearchRepository,
  VerifiedResearchItem,
} from '../../packages/research/src/types.js';
import {
  canonicalizeResearchUrl,
  verifyResearchItem,
} from '../../packages/research/src/verification.js';

class MemoryResearchRepository implements ResearchRepository {
  items = new Map<string, VerifiedResearchItem>();

  async upsert(item: VerifiedResearchItem): Promise<{ id: string; created: boolean }> {
    const created = !this.items.has(item.url);
    this.items.set(item.url, item);
    return { id: `research-${this.items.size}`, created };
  }
}

describe('research retrieval and verification', () => {
  it('parses RSS and Atom-compatible fields', async () => {
    const feed = `<?xml version="1.0"?><rss><channel><item>
      <title>AI agents and programming education</title>
      <link>https://university.edu/research/agents?utm_source=rss</link>
      <description><![CDATA[Students tested agents in a software engineering course.]]></description>
      <pubDate>Fri, 14 Aug 2026 04:00:00 GMT</pubDate>
    </item></channel></rss>`;
    const fetchImpl = vi.fn(async () => new Response(feed, { status: 200 }));
    const provider = new RssResearchProvider({
      sources: [
        {
          name: 'University research',
          url: 'https://university.edu/feed.xml',
          category: 'AI_EDUCATION',
          primary: true,
        },
      ],
      fetchImpl: fetchImpl as typeof fetch,
    });
    const items = await provider.retrieve(new Date('2026-08-14T06:00:00Z'));
    expect(items).toMatchObject([
      {
        title: 'AI agents and programming education',
        summary: 'Students tested agents in a software engineering course.',
        sourceName: 'University research',
      },
    ]);
  });

  it('canonicalizes tracking URLs and verifies authoritative items', () => {
    expect(
      canonicalizeResearchUrl('https://example.edu/paper?utm_campaign=test&b=2&a=1#results'),
    ).toBe('https://example.edu/paper?a=1&b=2');
    const item = verifyResearchItem(
      {
        title: 'Assessment with AI agents',
        url: 'https://example.edu/paper',
        summary: 'A university study of students learning software engineering with agents.',
        category: 'AI_EDUCATION',
        sourceName: 'Example University',
        isPrimarySource: true,
      },
      new Date('2026-08-14T06:00:00Z'),
    );
    expect(item.status).toBe('VERIFIED');
    expect(item.relevanceScore).toBeGreaterThanOrEqual(65);
  });

  it('deduplicates canonical URLs before persistence', async () => {
    const repository = new MemoryResearchRepository();
    const provider = {
      retrieve: async () => [
        {
          title: 'AI learning study',
          url: 'https://example.edu/study?utm_source=one',
          summary: 'Students learn programming with an AI agent.',
          category: 'AI_EDUCATION',
          sourceName: 'University',
          isPrimarySource: true,
        },
        {
          title: 'AI learning study',
          url: 'https://example.edu/study?utm_source=two',
          summary: 'Students learn programming with an AI agent.',
          category: 'AI_EDUCATION',
          sourceName: 'University',
          isPrimarySource: true,
        },
      ],
    };
    const result = await new DailyResearchService([provider], repository).run(
      new Date('2026-08-14T06:00:00Z'),
    );
    expect(result).toMatchObject({ retrieved: 2, unique: 1, created: 1, verified: 1 });
    expect(repository.items).toHaveLength(1);
  });

  it('rejects stale and future-dated feed items', () => {
    const base = {
      title: 'AI agents and learning',
      url: 'https://example.edu/agents',
      summary: 'A university study of AI agents in software learning.',
      category: 'AI_EDUCATION',
      sourceName: 'Example University',
      isPrimarySource: true,
    };
    const now = new Date('2026-08-14T06:00:00Z');
    expect(
      verifyResearchItem({ ...base, publishedAt: new Date('2026-06-01T00:00:00Z') }, now, 30)
        .status,
    ).toBe('REJECTED');
    expect(
      verifyResearchItem({ ...base, publishedAt: new Date('2026-08-16T12:00:00Z') }, now, 30)
        .status,
    ).toBe('REJECTED');
  });
});
