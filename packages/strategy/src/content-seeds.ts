import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ContentPillar } from '@1122/shared';

const pillars: ContentPillar[] = [
  'AI_EDUCATION',
  'BUILDERS',
  'LEARNING',
  '1122',
  'TECHNOLOGY',
  'QUESTIONS',
  'COMMUNITY',
  'BEHIND_THE_SCENES',
];

export interface InternalContentSeed {
  id: string;
  coreIdea: string;
  pillar: ContentPillar;
  objective: string;
  score: number;
}

export async function loadInternalContentSeeds(
  path = process.env.CONTENT_SEEDS_FILE?.trim() || 'context/content-seeds.json',
): Promise<InternalContentSeed[]> {
  const value: unknown = JSON.parse(await readFile(resolve(path), 'utf8'));
  if (!Array.isArray(value)) throw new Error('Internal content seeds must be a JSON array');
  return value.map((entry, index) => parseSeed(entry, index));
}

function parseSeed(value: unknown, index: number): InternalContentSeed {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Internal content seed ${index} is invalid`);
  }
  const seed = value as Record<string, unknown>;
  if (
    typeof seed.id !== 'string' ||
    !/^[a-z0-9][a-z0-9-]*$/u.test(seed.id) ||
    typeof seed.coreIdea !== 'string' ||
    seed.coreIdea.trim().length < 40 ||
    typeof seed.pillar !== 'string' ||
    !pillars.includes(seed.pillar as ContentPillar) ||
    typeof seed.objective !== 'string' ||
    typeof seed.score !== 'number' ||
    seed.score < 65 ||
    seed.score > 100
  ) {
    throw new Error(`Internal content seed ${index} has invalid fields`);
  }
  return seed as unknown as InternalContentSeed;
}
