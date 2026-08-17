import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const requiredFiles = [
  'context/1122.md',
  'context/philosophy.md',
  'context/audience.md',
  'context/voice.md',
  'context/programs.md',
  'context/terminology.md',
  'context/positioning.md',
  'context/forbidden-language.md',
  'context/editorial-principles.md',
  'brand/BRAND.md',
] as const;

export async function loadMarketingContext(root = process.cwd()): Promise<string> {
  const entries = await Promise.all(
    requiredFiles.map(async (relativePath) => {
      const body = await readFile(resolve(root, relativePath), 'utf8');
      return `## ${relativePath}\n\n${body.trim()}`;
    }),
  );
  return entries.join('\n\n');
}
