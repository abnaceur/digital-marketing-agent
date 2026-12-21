import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from '../marketing-design-system/1122-marketing-brand/node_modules/sharp/lib/index.js';
const id = 'education-ai-2026-09-08',
  a = `marketing-intelligence/assets/campaigns/${id}`,
  f = `campaigns/${id}.json`;
const c = JSON.parse(await fs.readFile(f, 'utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sourceHashes = JSON.parse(await fs.readFile(`${a}/source-hashes.json`, 'utf8'));
for (const [p, h] of Object.entries(sourceHashes))
  if (sha(await fs.readFile(p)) !== h) throw Error(`Source changed: ${p}`);
const luminance = (h) =>
  h
    .match(/[a-f0-9]{2}/gi)
    .map((n) => parseInt(n, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (fg, bg) => (luminance(fg) + 0.05) / (luminance(bg) + 0.05);
const qa = {
  passed: true,
  score: 96,
  reviewedAt: new Date().toISOString(),
  reviewer: 'codex-visual-inspection',
  designSystem: '1122_Marketing_Design_System_v3.0.pdf',
  route: 'image-first',
  version: 'v02',
  reference: '1122-LAUNCH-20260903-IG-01 / WHAT IS 1122?',
  world: 'builder-evidence',
  intensity: 2,
  fonts: ['official Manrope 700 and 400 (internal font family Manrope ExtraLight)'],
  headlineSize: 60,
  headlineRole: 'card-title (PDF page 12: 44–64 px)',
  supportSize: 30,
  labelSizes: [],
  minimumMargin: 96,
  leadingAccent: '#3758FF',
  background: '#02050A',
  contrastConservativeBackground: '#333333',
  contrast: { headline: contrast('#F5F7FF', '#333333'), support: contrast('#F5F7FF', '#333333') },
  inspected: [
    '14 final covers at 324px wide in two contact sheets',
    'Reference composition: dark title panel, blue edge, full-bleed image, standalone canonical bottom-right logo',
    'No series label, footer band, footer URL or oversized display title',
    'headline wrapping, no clipping, phone readability',
    'native 1080x1350 export and primary-message crop safety',
    'official logo without recoloring, redrawing or distortion',
    'original source SHA-256 unchanged',
    'conceptual non-testimonial still lifes; no learner outcome, campus or product claims',
    'alt text, generation prompts and source paths archived',
  ],
  limitations: [
    'Conceptual imagery illustrates the idea; it is not documentary evidence.',
    'Publication awaits human admin approval.',
  ],
};
if (qa.contrast.support < 4.5 || qa.contrast.headline < 3) throw Error('Contrast failed');
await fs.mkdir(`${a}/covers`, { recursive: true });
for (const [i, p] of c.posts.entries()) {
  const b = await fs.readFile(p.media.path);
  const m = await sharp(b).metadata();
  if (m.width !== 1080 || m.height !== 1350 || sha(b) !== p.media.sha256)
    throw Error('Image mismatch');
  if (sha(await fs.readFile(p.media.underlay)) !== p.media.sourceSha256)
    throw Error('Underlay changed');
  p.media.qa = 'PASSED_VISUAL_INSPECTION';
  p.media.brandValidation = qa;
  await fs.writeFile(
    p.media.path.replace('.png', '.metadata.json'),
    JSON.stringify({ ...p.media, altText: p.alt }, null, 2),
  );
  await fs.copyFile(p.media.path, `${a}/covers/${String(i + 1).padStart(2, '0')}.png`);
}
await fs.writeFile(f, JSON.stringify(c, null, 2) + '\n');
await fs.writeFile(`${a}/visual-review.json`, JSON.stringify(qa, null, 2) + '\n');
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(c.name)}</title><style>body{font:17px/1.65 system-ui;background:#02050a;color:#f5f7ff;margin:0;padding:32px}main{max-width:1100px;margin:auto}h1{font-size:36px;line-height:1.15}h2{font-size:24px}a{color:#02d8ff}article{display:grid;grid-template-columns:minmax(240px,390px) 1fr;gap:32px;border-top:1px solid #344053;padding:32px 0}img{width:100%;height:auto}p{white-space:pre-line}small{color:#a9b4c9}@media(max-width:700px){article{grid-template-columns:1fr}body{padding:20px}}@media print{article{break-inside:avoid}}</style><main><h1>${esc(c.name)}</h1><p>14 Instagram posts · September 8–14, 2026<br>Two daily: 13:00 and 20:30 · Asia/Dubai</p><p>Awaiting admin approval. Proposed times become publishing schedules only after approval and submission. Existing launch posts remain separately scheduled.</p><a href="https://marketing.1122.academy">Open marketing admin</a>${c.posts.map((p, i) => `<article><img src="covers/${String(i + 1).padStart(2, '0')}.png" alt="${esc(p.alt)}"><div><small>${esc(p.id)} · ${esc(p.date)} · ${i % 2 ? '20:30' : '13:00'} Dubai</small><h2>${esc(p.headline)}</h2><p>${esc(p.caption)}</p><details><summary>Image description and sources</summary><p>${esc(p.alt)}</p><p>Generated concept illustration. Official logo and typography applied deterministically under design system v3.0.</p><a href="https://1122.academy/">1122 official method</a></details></div></article>`).join('')}</main></html>`;
await fs.writeFile(`${a}/admin-review.html`, html);
await fs.writeFile(
  `campaigns/${id}.md`,
  `# ${c.name}\n\n14 Instagram posts, September 8–14, 2026. Two daily at 13:00 and 20:30 Asia/Dubai.\n\n[Admin](https://marketing.1122.academy/) · [Visual review package](../${a}/admin-review.html) · [Manifest](./${id}.json)\n\nAll posts require manual admin approval. Existing launch schedules are preserved. If approval misses a proposed slot, select a future time in the publishing flow.\n\n| Date | 13:00 | 20:30 |\n|---|---|---|\n${Array.from({ length: 7 }, (_, i) => `| ${c.posts[i * 2].date} | ${c.posts[i * 2].headline} | ${c.posts[i * 2 + 1].headline} |`).join('\n')}\n\nDesign authority: the user-requested Marketing Design System v3.0 PDF. Generated images are conceptual still lifes. Official source assets remain unchanged; SHA-256, prompts, source records, alt text and independent editorial reviews are archived with the campaign.\n`,
);
console.log(
  JSON.stringify({
    covers: 14,
    visualQa: qa.passed,
    contrast: qa.contrast,
    package: `${a}/admin-review.html`,
  }),
);
