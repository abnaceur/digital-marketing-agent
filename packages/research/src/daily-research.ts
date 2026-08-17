import type { ResearchProvider, ResearchRepository, VerifiedResearchItem } from './types.js';
import { verifyResearchItem } from './verification.js';

export interface DailyResearchResult {
  retrieved: number;
  unique: number;
  created: number;
  updated: number;
  verified: number;
  discovered: number;
  rejected: number;
  ids: string[];
}

export class DailyResearchService {
  constructor(
    private readonly providers: ResearchProvider[],
    private readonly repository: ResearchRepository,
  ) {}

  async run(retrievedAt = new Date()): Promise<DailyResearchResult> {
    const batches = await Promise.all(
      this.providers.map((provider) => provider.retrieve(retrievedAt)),
    );
    const raw = batches.flat();
    const unique = new Map<string, VerifiedResearchItem>();
    for (const item of raw) {
      const verified = verifyResearchItem(item, retrievedAt);
      const existing = unique.get(verified.url);
      if (!existing || verified.sourceQualityScore > existing.sourceQualityScore) {
        unique.set(verified.url, verified);
      }
    }
    const result: DailyResearchResult = {
      retrieved: raw.length,
      unique: unique.size,
      created: 0,
      updated: 0,
      verified: 0,
      discovered: 0,
      rejected: 0,
      ids: [],
    };
    for (const item of unique.values()) {
      const stored = await this.repository.upsert(item);
      result.ids.push(stored.id);
      if (stored.created) result.created += 1;
      else result.updated += 1;
      if (item.status === 'VERIFIED') result.verified += 1;
      else if (item.status === 'DISCOVERED') result.discovered += 1;
      else result.rejected += 1;
    }
    return result;
  }
}
