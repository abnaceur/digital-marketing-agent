import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { prisma } from '../packages/database/src/index.js';

const root = resolve(process.env.PROJECT_ROOT ?? '.');
const campaign = JSON.parse(
  await readFile(resolve(root, 'campaigns/1122-launch-2026.json'), 'utf8'),
) as { id: string; posts: Array<{ id: string; date: string; platform: 'INSTAGRAM' | 'X' }> };

function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

const published = await prisma.postizPublication.count({
  where: { variant: { content: { sourceReference: { startsWith: `${campaign.id}:` } } } },
});
if (published !== 0) throw new Error(`Refusing media refresh: ${published} publication records exist`);

for (const post of campaign.posts) {
  const relativePath = `generated/campaigns/1122-launch-2026/${post.date}/${post.platform.toLowerCase()}/${post.id}.png`;
  const absolutePath = resolve(root, relativePath);
  const image = await readFile(absolutePath);
  const metadata = JSON.parse(
    await readFile(absolutePath.replace(/\.png$/u, '.metadata.json'), 'utf8'),
  ) as Record<string, unknown>;
  if (metadata.qa !== 'PASSED_VISUAL_INSPECTION') {
    throw new Error(`Refusing uninspected replacement for ${post.id}`);
  }
  await prisma.mediaAsset.update({
    where: { id: deterministicUuid(`${post.id}:media`) },
    data: {
      path: relativePath,
      sha256: createHash('sha256').update(image).digest('hex'),
      metadata,
      width: post.platform === 'INSTAGRAM' ? 1080 : 1600,
      height: post.platform === 'INSTAGRAM' ? 1350 : 900,
    },
  });
}

await prisma.auditLog.create({
  data: {
    actor: 'codex-production-campaign',
    action: 'CAMPAIGN_MEDIA_UNIQUENESS_REFRESHED',
    entityType: 'Campaign',
    entityId: campaign.id,
    metadata: { inventory: campaign.posts.length, uniqueUnderlays: campaign.posts.length, imageQa: 'PASSED_VISUAL_INSPECTION' },
  },
});

console.info(`Refreshed ${campaign.posts.length} campaign media assets without changing approval state`);
await prisma.$disconnect();
