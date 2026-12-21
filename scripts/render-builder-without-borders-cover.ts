import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { composeBrandedImage, loadAndValidateBrandConfig } from '../packages/media/src/index.js';

const root = process.cwd();
const inputPath = resolve(
  root,
  'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders-underlay.png',
);
const outputPath = resolve(
  root,
  'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders-instagram.png',
);

const brandResult = await loadAndValidateBrandConfig(root);
if (!brandResult.ready) throw new Error(brandResult.issues.join('\n'));
const template = brandResult.config.templates.get('instagram-portrait');
if (!template) throw new Error('Instagram portrait template is missing');

const image = await composeBrandedImage({
  underlyingImage: await readFile(inputPath),
  template,
  brand: brandResult.config,
  headline: 'ONE PROBLEM. SEVERAL LANGUAGES.',
  body: 'Code. Circuits. Materials. People.',
});

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, image);
