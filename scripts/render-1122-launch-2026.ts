import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeBrandedImage, loadAndValidateBrandConfig } from '../packages/media/src/index.js';

type Post = {
  id: string;
  date: string;
  platform: 'INSTAGRAM' | 'X';
  scheduledAt: string;
  phase: string;
  theme: string;
  headline: string;
  body: string;
  copy: string;
  underlay: 'curiosity' | 'reveal' | 'sahara';
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const campaignRoot = resolve(root, 'generated/campaigns/1122-launch-2026');
const inventory = JSON.parse(
  await readFile(resolve(root, 'campaigns/1122-launch-2026.json'), 'utf8'),
) as { id: string; posts: Post[]; sourceProvenance: string[] };
const requestedPostIds = new Set(
  (process.env.POST_IDS ?? '')
    .split(',')
    .map((postId) => postId.trim())
    .filter(Boolean),
);
const posts = requestedPostIds.size
  ? inventory.posts.filter((post) => requestedPostIds.has(post.id))
  : inventory.posts;
if (requestedPostIds.size && posts.length !== requestedPostIds.size) {
  const found = new Set(posts.map((post) => post.id));
  const missing = [...requestedPostIds].filter((postId) => !found.has(postId));
  throw new Error(`Unknown campaign post IDs: ${missing.join(', ')}`);
}
const brandResult = await loadAndValidateBrandConfig(root);
if (!brandResult.ready) throw new Error(brandResult.issues.join('\n'));

const logo = await readFile(brandResult.config.logoPath);
const logoSha256 = createHash('sha256').update(logo).digest('hex');
if (logoSha256 !== '82f1cbfa03051847e0a21f4c628df41ce6e02676a06dd58849df4e9bfaaf7186') {
  throw new Error('Official logo hash does not match the approved canonical asset');
}

for (const post of posts) {
  const templateId = post.platform === 'INSTAGRAM' ? 'instagram-portrait' : 'x';
  const template = brandResult.config.templates.get(templateId);
  if (!template) throw new Error(`Missing template ${templateId}`);
  // A dedicated generated composition per scheduled post prevents repeated
  // covers whose only meaningful difference is the overlaid copy.
  const masterPath = resolve(campaignRoot, 'underlays', `${post.id}.png`);
  const master = await readFile(masterPath);
  const headlineScale =
    post.platform === 'INSTAGRAM' && post.headline.length > 35
      ? 30
      : post.platform === 'INSTAGRAM' && post.headline.length > 20
        ? 38
      : brandResult.config.typography.scale.headline;
  const exportBrand = {
    ...brandResult.config,
    typography: {
      ...brandResult.config.typography,
      scale: { ...brandResult.config.typography.scale, headline: headlineScale },
    },
  };
  const outputPath = resolve(
    campaignRoot,
    post.date,
    post.platform.toLowerCase(),
    `${post.id}.png`,
  );
  const metadataPath = outputPath.replace(/\.png$/u, '.metadata.json');
  await mkdir(dirname(outputPath), { recursive: true });
  const output = await composeBrandedImage({
    underlyingImage: master,
    template,
    brand: exportBrand,
    headline: post.headline,
    body: post.body,
  });
  await writeFile(outputPath, output);
  const outputSha256 = createHash('sha256').update(output).digest('hex');
  const masterSha256 = createHash('sha256').update(master).digest('hex');
  await writeFile(
    metadataPath,
    `${JSON.stringify(
      {
        campaign: inventory.id,
        date: post.date,
        platform: post.platform.toLowerCase(),
        postId: post.id,
        theme: post.theme,
        source: 'unique-generated-underlay-plus-deterministic-brand-export',
        master: masterPath.slice(root.length + 1),
        masterSha256,
        logo: 'official',
        logoPath: brandResult.config.logoPath.slice(root.length + 1),
        logoSha256,
        dimensions: { width: template.width, height: template.height },
        outputSha256,
        scheduledAt: post.scheduledAt,
        qa: 'PENDING_VISUAL_INSPECTION',
        provenance: inventory.sourceProvenance,
      },
      null,
      2,
    )}\n`,
  );
}

console.info(`Rendered ${posts.length} campaign images to ${campaignRoot}`);
