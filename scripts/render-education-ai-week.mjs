import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from '../marketing-design-system/1122-marketing-brand/node_modules/sharp/lib/index.js';
const id = 'education-ai-2026-09-08',
  archive = `marketing-intelligence/assets/campaigns/${id}`,
  out = `generated/campaigns/${id}/v02`;
const campaign = JSON.parse(await fs.readFile(`campaigns/${id}.json`, 'utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const esc = (s) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  );
const logoPath = 'brand/logos/primary.png',
  logo = await fs.readFile(logoPath);
if (sha(logo) !== '82f1cbfa03051847e0a21f4c628df41ce6e02676a06dd58849df4e9bfaaf7186')
  throw Error('Canonical logo changed');
const sized = await sharp(logo).resize({ width: 160, withoutEnlargement: true }).png().toBuffer(),
  lm = await sharp(sized).metadata();
const sourceHashes = JSON.parse(await fs.readFile(`${archive}/source-hashes.json`, 'utf8'));
for (const [p, h] of Object.entries(sourceHashes))
  if (sha(await fs.readFile(p)) !== h) throw Error('Immutable source changed');
await fs.mkdir(out, { recursive: true });
await fs.mkdir(`${archive}/v02/covers`, { recursive: true });
async function width(s, font) {
  return (await sharp({ text: { text: esc(s), font, dpi: 72 } }).metadata()).width;
}
async function wrap(s, font, max) {
  const lines = [];
  let line = '';
  for (const word of s.split(' ')) {
    let next = (line + ' ' + word).trim();
    if (line && (await width(next, font)) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
for (const [i, p] of campaign.posts.entries()) {
  const source = await fs.readFile(p.media.underlay);
  if (sha(source) !== p.media.sourceSha256) throw Error('Source image changed');
  const lines = await wrap(p.headline, 'Manrope ExtraLight Bold 60', 800);
  if (lines.length > 2) throw Error(`Title too long: ${p.id}`);
  if ((await width(p.support, 'Manrope ExtraLight Medium 30')) > 800)
    throw Error('Support overflow');
  const firstY = 208,
    lastY = firstY + (lines.length - 1) * 68,
    supportY = lastY + 48,
    panelHeight = supportY + 32 - 112;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><defs><linearGradient id="bottom" x1="0" y1="0" x2="0" y2="1"><stop offset=".8" stop-color="#02050A" stop-opacity="0"/><stop offset="1" stop-color="#02050A" stop-opacity=".6"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#bottom)"/><rect x="96" y="112" width="888" height="${panelHeight}" rx="12" fill="#02050A" fill-opacity=".94"/><rect x="96" y="112" width="12" height="${panelHeight}" fill="#3758FF"/><text font-family="Manrope ExtraLight" font-size="60" font-weight="700" fill="#F5F7FF">${lines.map((line, j) => `<tspan x="128" y="${firstY + j * 68}">${esc(line)}</tspan>`).join('')}</text><text x="128" y="${supportY}" font-family="Manrope ExtraLight" font-size="30" font-weight="400" fill="#F5F7FF">${esc(p.support)}</text></svg>`;
  const b = await sharp(source)
    .resize(1080, 1350, { fit: 'cover' })
    .composite([
      { input: Buffer.from(svg), left: 0, top: 0 },
      { input: sized, left: 1080 - 64 - lm.width, top: 1350 - 64 - lm.height },
    ])
    .png()
    .toBuffer();
  const n = String(i + 1).padStart(2, '0'),
    file = `${out}/${n}.png`;
  await fs.writeFile(file, b);
  await fs.writeFile(`${archive}/v02/${n}.overlay.svg`, svg);
  await fs.writeFile(`${archive}/v02/covers/${n}.png`, b);
  const previous = { path: p.media.path, sha256: p.media.sha256 };
  p.media = {
    ...p.media,
    path: file,
    sha256: sha(b),
    logoSha256: sha(logo),
    logoPath,
    template: 'what-is-1122-image-first-v02',
    route: 'image-first',
    fontFamilies: ['Manrope'],
    titleRole: 'card-title',
    headlineSize: 60,
    supportSize: 30,
    accent: '#3758FF',
    panel: { x: 96, y: 112, width: 888, height: panelHeight },
    logoPlacement: {
      x: 1080 - 64 - lm.width,
      y: 1350 - 64 - lm.height,
      width: lm.width,
      height: lm.height,
    },
    removed: ['series index', 'footer band', 'footer website', 'oversized display title'],
    previousVersion: previous,
    qa: 'PENDING_VISUAL_INSPECTION',
    brandValidation: null,
  };
  await fs.writeFile(file.replace('.png', '.metadata.json'), JSON.stringify(p.media, null, 2));
}
await fs.writeFile(`campaigns/${id}.json`, JSON.stringify(campaign, null, 2) + '\n');
for (let g = 0; g < 2; g++) {
  const cells = [];
  for (const [j, p] of campaign.posts.slice(g * 7, g * 7 + 7).entries())
    cells.push({
      input: await sharp(p.media.path).resize(324, 405).toBuffer(),
      left: (j % 4) * 324,
      top: Math.floor(j / 4) * 405,
    });
  await sharp({ create: { width: 1296, height: 810, channels: 3, background: '#02050A' } })
    .composite(cells)
    .png()
    .toFile(`${archive}/v02/contact-sheet-${g + 1}.png`);
}
console.log('Rendered 14 v02 covers using the reference layout and PDF typography/tokens.');
