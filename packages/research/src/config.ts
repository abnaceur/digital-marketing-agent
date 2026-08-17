import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ResearchSourceConfig } from './types.js';

export function parseResearchSources(raw = process.env.RESEARCH_RSS_FEEDS) {
  const configured = raw?.trim()
    ? raw
    : readFileSync(
        resolve(process.env.RESEARCH_SOURCES_FILE?.trim() || 'config/research-sources.json'),
        'utf8',
      );
  const value: unknown = JSON.parse(configured);
  if (!Array.isArray(value)) throw new Error('RESEARCH_RSS_FEEDS must be a JSON array');
  return value.map((item, index): ResearchSourceConfig => {
    if (!item || typeof item !== 'object') throw new Error(`Research source ${index} is invalid`);
    const source = item as Record<string, unknown>;
    if (
      typeof source.name !== 'string' ||
      typeof source.url !== 'string' ||
      typeof source.category !== 'string' ||
      typeof source.primary !== 'boolean'
    ) {
      throw new Error(`Research source ${index} requires name, url, category, and primary`);
    }
    const url = new URL(source.url);
    if (url.protocol !== 'https:') throw new Error(`Research source ${index} must use HTTPS`);
    return {
      name: source.name,
      url: url.toString(),
      category: source.category,
      primary: source.primary,
    };
  });
}
