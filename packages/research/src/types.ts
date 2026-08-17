export interface ResearchSourceConfig {
  name: string;
  url: string;
  category: string;
  primary: boolean;
}

export interface RawResearchItem {
  title: string;
  url: string;
  summary: string;
  category: string;
  publishedAt?: Date;
  sourceName: string;
  isPrimarySource: boolean;
}

export interface VerifiedResearchItem {
  title: string;
  url: string;
  sourceDomain: string;
  publishedAt?: Date;
  retrievedAt: Date;
  summary: string;
  category: string;
  sourceQualityScore: number;
  relevanceScore: number;
  status: 'DISCOVERED' | 'VERIFIED' | 'REJECTED';
}

export interface ResearchProvider {
  retrieve(retrievedAt?: Date): Promise<RawResearchItem[]>;
}

export interface ResearchRepository {
  upsert(item: VerifiedResearchItem): Promise<{ id: string; created: boolean }>;
}
