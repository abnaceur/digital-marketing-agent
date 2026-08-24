import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { composeBrandedImage, loadAndValidateBrandConfig } from '../packages/media/src/index.js';

const root = process.cwd();
const outputRoot = resolve(root, 'campaigns/assets/2026-08-launch/day-1');
const covers = [
  [
    'sahara-1226.png',
    'sahara-common-core-underlay.png',
    '1122 is launching soon',
    'Prepare for Sahara. Prepare to build.',
  ],
  [
    'ai-1326.png',
    'ai-project-peer-learning-underlay.png',
    'AI changed the first draft',
    'Judgment still belongs to the builder.',
  ],
  [
    'sahara-1700.png',
    'sahara-common-core-underlay.png',
    'Preparation starts before enrollment',
    'Practice operating without a script.',
  ],
  [
    'ai-1800.png',
    'ai-project-peer-learning-underlay.png',
    'Projects test understanding',
    'A generated answer is only a starting point.',
  ],
  [
    'sahara-2100.png',
    'sahara-common-core-underlay.png',
    'What builders practice',
    'Questions. Evidence. Tests. Revision.',
  ],
  [
    'ai-2200.png',
    'ai-project-peer-learning-underlay.png',
    'Peers expose blind spots',
    'Make your reasoning visible.',
  ],
] as const;

const brandResult = await loadAndValidateBrandConfig(root);
if (!brandResult.ready) throw new Error(brandResult.issues.join('\n'));
const template = brandResult.config.templates.get('instagram-portrait');
if (!template) throw new Error('Instagram portrait template is missing');

for (const [filename, underlay, headline, body] of covers) {
  const outputPath = resolve(outputRoot, filename);
  await mkdir(dirname(outputPath), { recursive: true });
  const image = await composeBrandedImage({
    underlyingImage: await readFile(resolve(root, 'campaigns/assets/2026-08-launch', underlay)),
    template,
    brand: brandResult.config,
    headline,
    body,
  });
  await writeFile(outputPath, image);
}
