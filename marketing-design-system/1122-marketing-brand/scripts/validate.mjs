import { createHash } from 'node:crypto';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { formats, root, routeNames, worldNames } from './lib/system.mjs';

const failures = [];
const warnings = [];
const pass = (condition, message) => { if (!condition) failures.push(message); };
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

async function filesRecursively(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.name === 'node_modules') continue;
    if (entry.isDirectory()) output.push(...await filesRecursively(target)); else output.push(target);
  }
  return output;
}

async function validateSources() {
  const sourceManifest = JSON.parse(await readFile(path.join(root,'brand/references/SOURCE_ASSETS.json'),'utf8'));
  for (const source of sourceManifest.sources) {
    const file = path.join(root, source.path);
    try { pass(sha256(await readFile(file)) === source.sha256, `Official source hash changed: ${source.path}`); }
    catch { failures.push(`Missing official source: ${source.path}`); }
  }
  for (const file of ['1122-logo-white.svg','1122-logo-black.svg','1122-logo-white.png','1122-logo-black.png','1122-logo-icon-white.svg','1122-logo-icon-black.svg']) {
    try { await access(path.join(root,'brand/logo',file)); } catch { failures.push(`Missing required logo variant: ${file}`); }
  }
}

async function validateGeneratedAsset(jsonPath) {
  let metadata;
  try { metadata = JSON.parse(await readFile(jsonPath,'utf8')); } catch { failures.push(`Invalid JSON: ${jsonPath}`); return; }
  if (!metadata.files || !metadata.campaign) return;
  for (const field of ['campaign','domain','series','platform','format','visualWorld','composition','intensity','accent','headline','status','createdAt','version']) pass(metadata[field] !== undefined && metadata[field] !== '', `${jsonPath}: missing ${field}`);
  pass(routeNames.includes(metadata.composition), `${jsonPath}: unknown composition ${metadata.composition}`);
  pass(worldNames.includes(metadata.visualWorld), `${jsonPath}: unknown visual world ${metadata.visualWorld}`);
  pass(metadata.intensity >= 1 && metadata.intensity <= 5, `${jsonPath}: intensity outside 1–5`);
  if (metadata.intensity === 5) pass(['launch','reveal'].includes(metadata.campaign), `${jsonPath}: reveal intensity used outside launch/reveal`);
  const words = metadata.headline.trim().split(/\s+/).length;
  pass(words >= 2 && words <= 12, `${jsonPath}: cover headline is not 2–12 words`);
  pass((metadata.support || '').trim().split(/\s+/).filter(Boolean).length <= 18, `${jsonPath}: support line exceeds 18 words`);
  pass(metadata.syntheticPeople === false, `${jsonPath}: synthetic-person state must be explicit and false for generated kit assets`);
  const directory = path.dirname(jsonPath);
  const png = path.join(directory, metadata.files.png);
  const svg = path.join(directory, metadata.files.svg);
  try {
    const info = await sharp(png).metadata();
    pass(`${info.width}x${info.height}` === metadata.format, `${png}: raster dimensions do not match metadata`);
  } catch { failures.push(`Missing or invalid PNG: ${png}`); }
  try {
    const text = await readFile(svg,'utf8');
    pass(text.includes('1122-logo-') || text.includes('data:image/svg+xml'), `${svg}: official logo is not embedded`);
    pass(text.includes(`width="${metadata.format.split('x')[0]}"`), `${svg}: SVG width mismatch`);
    pass(text.includes('Manrope') && text.includes('DM Mono'), `${svg}: approved font families not declared`);
  } catch { failures.push(`Missing or invalid SVG: ${svg}`); }
}

async function validateCounts(files) {
  const approved = files.filter(file => file.includes('/benchmarks/approved/') && file.endsWith('.json')).length;
  const rejected = files.filter(file => file.includes('/benchmarks/rejected/') && file.endsWith('.json')).length;
  const components = files.filter(file => file.includes('/components/') && file.endsWith('.svg')).length;
  const worlds = files.filter(file => file.includes('/visual-worlds/') && file.endsWith('/example.json')).length;
  const series = files.filter(file => file.includes('/templates/series/') && file.endsWith('.json')).length;
  pass(approved >= 20, `Approved benchmark count is ${approved}; expected at least 20`);
  pass(rejected >= 15, `Rejected benchmark count is ${rejected}; expected 15`);
  pass(components >= 12, `SVG component count is ${components}; expected at least 12`);
  pass(worlds === 8, `Visual-world example count is ${worlds}; expected 8`);
  pass(series === 9, `Social-series template count is ${series}; expected 9`);
  for (const key of Object.keys(formats)) pass(files.some(file => file.endsWith(`/templates/${formats[key].platform}/${key}.svg`)), `Missing format template ${key}`);
  for (const route of routeNames) pass(files.some(file => file.endsWith(`/templates/composition-routes/${route}.svg`)), `Missing composition route ${route}`);
  for (const domain of ['master','apply','sahara','core','community','insights']) pass(files.filter(file => file.includes(`/domains/${domain}/`) && file.endsWith('.json')).length >= 4, `${domain} requires a multi-format domain template set`);
}

await validateSources();
const files = await filesRecursively(root);
for (const file of files.filter(file => file.endsWith('.json') && !file.includes('package'))) await validateGeneratedAsset(file);
await validateCounts(files);
if (warnings.length) console.warn(warnings.join('\n'));
if (failures.length) {
  console.error(`QA FAILED (${failures.length})\n${failures.map(item=>`- ${item}`).join('\n')}`);
  process.exitCode = 1;
} else console.log(`QA PASSED: ${files.length} files inspected; identity sources, metadata, dimensions, templates, routes, worlds, and benchmark counts validated.`);
