import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { composeBrandedImage, loadAndValidateBrandConfig } from '../packages/media/src/index.js';

const root = process.cwd();
const metadataPath = resolve(root, 'marketing-intelligence/assets/apply/2026-09-03/how-to-apply-to-1122.metadata.json');
const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
const brandResult = await loadAndValidateBrandConfig(root);
if (!brandResult.ready) throw new Error(brandResult.issues.join('\n'));
const template = brandResult.config.templates.get('instagram-portrait');
if (!template) throw new Error('Missing instagram-portrait template');
const logo = await readFile(brandResult.config.logoPath);
const logoSha256 = createHash('sha256').update(logo).digest('hex');
if (logoSha256 !== '82f1cbfa03051847e0a21f4c628df41ce6e02676a06dd58849df4e9bfaaf7186') {
  throw new Error('Official logo hash mismatch');
}
const background = await readFile(resolve(root, metadata.media.generatedBackground));
const backgroundSha256 = createHash('sha256').update(background).digest('hex');
const output = await composeBrandedImage({
  underlyingImage: background,
  template,
  brand: { ...brandResult.config, typography: { ...brandResult.config.typography, scale: { ...brandResult.config.typography.scale, headline: 47 } } },
  headline: metadata.headline,
  body: metadata.body,
});
const outputPath = resolve(root, metadata.media.final);
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, output);
metadata.media.backgroundSha256 = backgroundSha256;
metadata.media.finalSha256 = createHash('sha256').update(output).digest('hex');
metadata.media.logoSha256 = logoSha256;
metadata.media.dimensions = { width: template.width, height: template.height };
metadata.media.qa = 'PENDING_VISUAL_INSPECTION';
await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(JSON.stringify(metadata.media, null, 2));
