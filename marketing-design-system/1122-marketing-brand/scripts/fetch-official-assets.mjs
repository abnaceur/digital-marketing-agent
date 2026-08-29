import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import potracePackage from 'potrace';
import { optimize } from 'svgo';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logoDir = path.join(root, 'brand/logo');
const fontDir = path.join(root, 'brand/typography/fonts');
const mediaDir = path.join(root, 'media/authentic');
const { trace } = potracePackage;

const sources = [
  ['brand/logo/1122-logo-white-source.webp', 'https://1122.academy/assets/1122-logo-white.webp', 'official live horizontal numeral artwork'],
  ['brand/logo/1122-icon-source.png', 'https://1122.academy/assets/1122-icon.png', 'official live icon source'],
  ['media/authentic/1122-hero-film-still.webp', 'https://1122.academy/media/hero/cover-poster.webp', 'official website hero film still'],
  ['media/authentic/1122-virtual-campus.webp', 'https://1122.academy/assets/learning/1122-virtual-campus.webp', 'official virtual campus image'],
  ['brand/typography/fonts/manrope-400.woff2', 'https://1122.academy/assets/manrope-latin-400-normal-PaqtzbVb.woff2', 'live website font'],
  ['brand/typography/fonts/manrope-500.woff2', 'https://1122.academy/assets/manrope-latin-500-normal-BYYD-dBL.woff2', 'live website font'],
  ['brand/typography/fonts/manrope-600.woff2', 'https://1122.academy/assets/manrope-latin-600-normal-4f0koTD-.woff2', 'live website font'],
  ['brand/typography/fonts/manrope-700.woff2', 'https://1122.academy/assets/manrope-latin-700-normal-BZp_XxE4.woff2', 'live website font'],
  ['brand/typography/fonts/manrope-800.woff2', 'https://1122.academy/assets/manrope-latin-800-normal-BfWYOv1c.woff2', 'live website font'],
  ['brand/typography/fonts/dm-mono-400.woff2', 'https://1122.academy/assets/dm-mono-latin-400-normal-4GdczIuU.woff2', 'live website font'],
  ['brand/typography/fonts/dm-mono-500.woff2', 'https://1122.academy/assets/dm-mono-latin-500-normal-DRMDZjhP.woff2', 'live website font']
];

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

async function fetchBuffer(url) {
  const response = await fetch(url, { headers: { 'user-agent': '1122-production-kit/3.0' } });
  if (!response.ok) throw new Error(`Unable to fetch ${url}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function writeOfficialSources() {
  const manifest = { checkedAt: new Date().toISOString(), policy: 'Original live assets are immutable inputs. Derivatives preserve source SHA-256.', sources: [] };
  for (const [relative, url, role] of sources) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    const buffer = await fetchBuffer(url);
    await writeFile(target, buffer);
    const record = { path: relative, url, role, sha256: sha256(buffer), bytes: buffer.length };
    manifest.sources.push(record);
    const parsed = path.parse(target);
    await writeFile(path.join(parsed.dir, `${parsed.name}.json`), `${JSON.stringify({ type: 'official-source', status: 'approved-source', immutable: true, ...record }, null, 2)}\n`);
  }
  await writeFile(path.join(root, 'brand/references/SOURCE_ASSETS.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function activeMask(input, kind) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < info.width * info.height; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    const luminance = .2126 * r + .7152 * g + .0722 * b;
    const active = kind === 'icon' ? a > 24 && luminance > 145 : a > 24;
    mask[i] = active ? 255 : 0;
  }
  return { mask, width: info.width, height: info.height };
}

async function monoPng(maskInfo, hex, output) {
  const rgb = hex.match(/[a-f\d]{2}/gi).map(value => Number.parseInt(value, 16));
  const rgba = Buffer.alloc(maskInfo.width * maskInfo.height * 4);
  for (let i = 0; i < maskInfo.width * maskInfo.height; i += 1) {
    rgba[i * 4] = rgb[0]; rgba[i * 4 + 1] = rgb[1]; rgba[i * 4 + 2] = rgb[2]; rgba[i * 4 + 3] = maskInfo.mask[i];
  }
  await sharp(rgba, { raw: { width: maskInfo.width, height: maskInfo.height, channels: 4 } }).png().toFile(output);
}

async function monoSvg(maskInfo, color, output) {
  const tracePixels = Buffer.alloc(maskInfo.width * maskInfo.height);
  for (let i = 0; i < tracePixels.length; i += 1) tracePixels[i] = 255 - maskInfo.mask[i];
  const bitmap = await sharp(tracePixels, { raw: { width: maskInfo.width, height: maskInfo.height, channels: 1 } }).png().toBuffer();
  const svg = await new Promise((resolve, reject) => trace(bitmap, { color, background: 'transparent', threshold: 128, turdSize: 2, optTolerance: .2 }, (error, result) => error ? reject(error) : resolve(result)));
  const clean = optimize(svg, { multipass: true, plugins: ['preset-default', { name: 'removeDimensions' }] }).data;
  await writeFile(output, `${clean}\n`);
}

async function deriveLogos() {
  const logoSource = path.join(logoDir, '1122-logo-white-source.webp');
  const iconSource = path.join(logoDir, '1122-icon-source.png');
  const logoMask = await activeMask(logoSource, 'logo');
  const iconMask = await activeMask(iconSource, 'icon');
  for (const [name, mask] of [['1122-logo', logoMask], ['1122-logo-icon', iconMask]]) {
    await monoPng(mask, '#FFFFFF', path.join(logoDir, `${name}-white.png`));
    await monoPng(mask, '#000000', path.join(logoDir, `${name}-black.png`));
    await monoSvg(mask, '#FFFFFF', path.join(logoDir, `${name}-white.svg`));
    await monoSvg(mask, '#000000', path.join(logoDir, `${name}-black.svg`));
  }
  const derivatives = {};
  for (const name of ['1122-logo-white.svg', '1122-logo-black.svg', '1122-logo-white.png', '1122-logo-black.png', '1122-logo-icon-white.svg', '1122-logo-icon-black.svg', '1122-logo-icon-white.png', '1122-logo-icon-black.png']) {
    derivatives[name] = sha256(await readFile(path.join(logoDir, name)));
  }
  await writeFile(path.join(logoDir, 'DERIVATIVES.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), method: 'Monochrome alpha/luminance derivation from official live artwork; SVG paths traced from the official pixels, never typeset.', derivatives }, null, 2)}\n`);
  for (const [basename, source] of [['1122-logo-white','1122-logo-white-source.webp'],['1122-logo-black','1122-logo-white-source.webp'],['1122-logo-icon-white','1122-icon-source.png'],['1122-logo-icon-black','1122-icon-source.png']]) {
    await writeFile(path.join(logoDir, `${basename}.json`), `${JSON.stringify({ type:'official-logo-derivative', status:'approved', source, method:'monochrome trace/recolor from official artwork; no typeset or AI recreation', files:{ svg:`${basename}.svg`, png:`${basename}.png` }, hashes:{ svg:derivatives[`${basename}.svg`], png:derivatives[`${basename}.png`] }, minimumDigitalWidthPx:basename.includes('icon')?24:80, minimumPrintWidthMm:basename.includes('icon')?null:22, version:'v01' }, null, 2)}\n`);
  }
}

await Promise.all([mkdir(logoDir, { recursive: true }), mkdir(fontDir, { recursive: true }), mkdir(mediaDir, { recursive: true })]);
await writeOfficialSources();
await deriveLogos();
console.log('Official assets fetched, hashed, and monochrome logo variants derived.');
