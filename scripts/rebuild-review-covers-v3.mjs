import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inputFromJson, resolveFormat, writeAsset } from '../marketing-design-system/1122-marketing-brand/scripts/lib/system.mjs';

const root = path.resolve(import.meta.dirname, '..');
const kitRoot = path.join(root, 'marketing-design-system/1122-marketing-brand');
const campaignPath = path.join(root, 'campaigns/1122-launch-2026.json');
const outputRoot = path.join(root, 'generated/campaigns/1122-launch-2026/v3');
const compose = ['compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.prod.yml'];

function psql(sql) {
  return execFileSync('docker', [...compose, 'exec', '-T', 'marketing-postgres', 'psql', '-U', 'marketing', '-d', 'marketing_agent', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  }).trim();
}

function sql(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

function uuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

function shiftDay(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function shiftTimestamp(value) {
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

const routes = {
  'Wait for Instructions': { domain: 'master', series: 'builder-question', route: 'text-void', visualWorld: 'system-blueprint', intensity: 2, accent: 'cyan' },
  'What Is a Builder': { domain: 'master', series: 'system-explainer', route: 'system-map', visualWorld: 'system-blueprint', intensity: 3, accent: 'cyan' },
  Ambiguity: { domain: 'master', series: 'builder-question', route: 'text-void', visualWorld: 'field-notes', intensity: 1, accent: 'gold' },
  'Stop Waiting for Permission': { domain: 'master', series: 'proof-log', route: 'split-proof', visualWorld: 'builder-evidence', intensity: 3, accent: 'cyan' },
  'Sahara Teaser': { domain: 'sahara', series: 'sahara-signal', route: 'warm-editorial', visualWorld: 'sahara-field', intensity: 3, accent: 'sand' },
  'What Is 1122': { domain: 'master', series: 'launch', route: 'text-void', visualWorld: 'dimensional-signal', intensity: 4, accent: 'violet' },
  Apply: { domain: 'apply', series: 'builder-question', route: 'serial-frame', visualWorld: 'system-blueprint', intensity: 3, accent: 'blue' },
  Discovery: { domain: 'apply', series: 'field-note', route: 'text-void', visualWorld: 'field-notes', intensity: 2, accent: 'gold' },
  Adaptation: { domain: 'master', series: 'proof-log', route: 'split-proof', visualWorld: 'builder-evidence', intensity: 3, accent: 'cyan' },
  Sahara: { domain: 'sahara', series: 'sahara-signal', route: 'serial-frame', visualWorld: 'sahara-field', intensity: 4, accent: 'sand' },
  'Learning Loop': { domain: 'master', series: 'system-explainer', route: 'system-map', visualWorld: 'system-blueprint', intensity: 3, accent: 'cyan' },
  'After Sahara': { domain: 'core', series: 'core-map', route: 'warm-editorial', visualWorld: 'core-engineering', intensity: 3, accent: 'bronze' },
  'Who Is Sahara For': { domain: 'sahara', series: 'sahara-signal', route: 'warm-editorial', visualWorld: 'sahara-field', intensity: 2, accent: 'sand' },
  Fit: { domain: 'sahara', series: 'builder-question', route: 'split-proof', visualWorld: 'sahara-field', intensity: 2, accent: 'sand' },
  Cohort: { domain: 'community', series: 'campus-pulse', route: 'image-first', visualWorld: 'documentary-builder', intensity: 2, accent: 'gold' },
  'Builder Prompt': { domain: 'master', series: 'builder-question', route: 'system-map', visualWorld: 'system-blueprint', intensity: 3, accent: 'cyan' },
  'Candidate Question': { domain: 'apply', series: 'builder-question', route: 'text-void', visualWorld: 'field-notes', intensity: 2, accent: 'gold' },
  'Coming Soon': { domain: 'sahara', series: 'sahara-signal', route: 'serial-frame', visualWorld: 'sahara-field', intensity: 4, accent: 'sand' },
  'Enter Sahara': { domain: 'apply', series: 'apply', route: 'serial-frame', visualWorld: 'system-blueprint', intensity: 4, accent: 'blue' },
};

const rowsJson = psql(`SELECT coalesce(json_agg(row_to_json(q)),'[]'::json)::text FROM (
  SELECT c.id AS "contentId", c.title AS "contentTitle", c."coreIdea", c."sourceReference",
         v.id AS "variantId", v.platform::text, v.title AS headline,
         to_char(v."scheduledAt", 'YYYY-MM-DD HH24:MI:SS.MS') AS "scheduledAt"
  FROM content c JOIN content_variants v ON v."contentId"=c.id
  WHERE c.status='REVIEW'
  ORDER BY v."scheduledAt", c.id, v.platform
) q;`);
const rows = JSON.parse(rowsJson);
if (rows.length !== 49) throw new Error(`Expected 49 review variants, found ${rows.length}`);

const officialSources = JSON.parse(await readFile(path.join(kitRoot, 'brand/references/SOURCE_ASSETS.json'), 'utf8'));
const sourceHashesBefore = new Map();
for (const source of officialSources.sources || []) {
  if (!source.path) continue;
  const file = path.join(kitRoot, source.path);
  const buffer = await readFile(file);
  sourceHashesBefore.set(file, createHash('sha256').update(buffer).digest('hex'));
}

const updates = [];
const contents = new Map();
for (const row of rows) {
  const route = routes[row.coreIdea];
  if (!route) throw new Error(`No design-system route for ${row.coreIdea}`);
  const oldDate = row.scheduledAt.slice(0, 10);
  const newDate = shiftDay(oldDate);
  const platform = row.platform.toLowerCase();
  const format = platform === 'instagram' ? 'instagram-feed-1080x1350' : 'x-landscape-1920x1080';
  const coverHook = row.headline.trim().split(/\s+/).length < 2 ? `${row.headline} / DAY 21` : row.headline;
  const alt = `${coverHook}. A 1122 ${route.visualWorld.replaceAll('-', ' ')} cover about ${row.coreIdea.toLowerCase()}.`;
  const input = inputFromJson({
    campaign: 'launch',
    ...route,
    platform,
    format,
    hook: coverHook,
    support: '',
    status: 'review',
    createdAt: newDate,
    version: 'v03',
    alt,
  });
  const directory = path.join(outputRoot, newDate, platform);
  const filename = `1122-launch-${newDate.replaceAll('-', '')}-${platform}-${row.variantId.slice(0, 8)}-v03`;
  const result = await writeAsset(input, directory, { filename });
  const resolvedFormat = resolveFormat(input.format, input.platform);
  const png = await readFile(result.pngPath);
  const sha256 = createHash('sha256').update(png).digest('hex');
  const relativePath = path.relative(root, result.pngPath);
  const assetId = uuid(`${row.variantId}:marketing-design-system-v3:${sha256}`);
  const metadata = {
    ...result.metadata,
    altText: alt,
    contentId: row.contentId,
    variantId: row.variantId,
    sourceMedia: result.metadata.sourceMedia,
    provenance: ['marketing-design-system/1122_Marketing_Design_System_v3.0.pdf', 'marketing-design-system/1122-marketing-brand', `content:${row.contentId}`, `variant:${row.variantId}`],
    rightsState: result.metadata.sourceMedia ? 'first-party-authentic-media-with-recorded-provenance' : 'deterministic-brand-system-graphics',
    claimRole: 'concept-only-not-evidence',
    syntheticPeople: false,
    outputSha256: sha256,
    previousSchedule: row.scheduledAt,
    scheduledAt: shiftTimestamp(row.scheduledAt),
    qa: 'PENDING_VISUAL_INSPECTION',
  };
  await writeFile(result.jsonPath, `${JSON.stringify({ ...metadata, files: { svg: path.basename(result.svgPath), png: path.basename(result.pngPath) } }, null, 2)}\n`);
  updates.push({ ...row, newDate, scheduledAt: shiftTimestamp(row.scheduledAt), assetId, relativePath, sha256, width: resolvedFormat.width, height: resolvedFormat.height, metadata });
  contents.set(row.contentId, { oldDate, newDate, coreIdea: row.coreIdea, sourceReference: row.sourceReference });
}

for (const [file, before] of sourceHashesBefore) {
  const after = createHash('sha256').update(await readFile(file)).digest('hex');
  if (after !== before) throw new Error(`Original source changed: ${file}`);
}

const statements = ['BEGIN;'];
for (const item of updates) {
  statements.push(`INSERT INTO media_assets (id,kind,path,"mimeType",sha256,width,height,"isOriginal",metadata,"createdAt") VALUES (${sql(item.assetId)},'IMAGE_BRANDED',${sql(item.relativePath)},'image/png',${sql(item.sha256)},${item.width},${item.height},false,${sql(JSON.stringify(item.metadata))}::jsonb,now()) ON CONFLICT (id) DO UPDATE SET path=excluded.path,sha256=excluded.sha256,metadata=excluded.metadata;`);
  statements.push(`UPDATE content_variants SET "mediaAssetIds"=ARRAY[${sql(item.assetId)}]::text[], "scheduledAt"=${sql(item.scheduledAt)}::timestamp, "updatedAt"=now() WHERE id=${sql(item.variantId)}::uuid AND "contentId"=${sql(item.contentId)}::uuid;`);
}
for (const [contentId, item] of contents) {
  statements.push(`UPDATE content SET title=${sql(`${item.newDate}: ${item.coreIdea}`)}, "sourceReference"=${sql(item.sourceReference)}, "updatedAt"=now() WHERE id=${sql(contentId)}::uuid AND status='REVIEW';`);
  statements.push(`INSERT INTO content_revisions (id,"contentId",revision,snapshot,reason,"createdBy","createdAt") SELECT gen_random_uuid(),${sql(contentId)}::uuid,coalesce(max(revision),0)+1,${sql(JSON.stringify({ designSystem: '1122 Marketing Design System v3.0', scheduleShiftDays: 1, coverVersion: 'v03', mediaPolicy: 'one native cover per variant; originals preserved' }))}::jsonb,'Rebuilt review covers with marketing design system v3 and shifted campaign start to current date','codex-marketing-design-system-v3',now() FROM content_revisions WHERE "contentId"=${sql(contentId)}::uuid;`);
}
statements.push(`UPDATE campaigns SET "startsAt"='2026-08-29 00:00:00'::timestamp,"endsAt"='2026-09-17 19:59:59.999'::timestamp,"updatedAt"=now() WHERE name='1122 launch campaign';`);
statements.push(`INSERT INTO audit_logs (id,actor,action,"entityType","entityId",metadata,"createdAt") VALUES (gen_random_uuid(),'codex-marketing-design-system-v3','REVIEW_COVERS_REBUILT','Campaign',NULL,${sql(JSON.stringify({ contentCount: contents.size, variantCount: updates.length, scheduleShiftDays: 1, coverVersion: 'v03', sourceMediaHashesVerified: sourceHashesBefore.size }))}::jsonb,now());`);
statements.push('COMMIT;');
psql(statements.join('\n'));

const campaign = JSON.parse(await readFile(campaignPath, 'utf8'));
for (const post of campaign.posts) {
  if (post.date === '2026-08-29') continue;
  post.date = shiftDay(post.date);
  post.scheduledAt = new Date(new Date(post.scheduledAt).getTime() + 86400000).toISOString().replace('.000Z', '+00:00');
}
await writeFile(campaignPath, `${JSON.stringify(campaign, null, 2)}\n`);

console.log(JSON.stringify({ ok: true, contentUpdated: contents.size, variantsUpdated: updates.length, firstSchedule: updates[0].scheduledAt, lastSchedule: updates.at(-1).scheduledAt, outputRoot: path.relative(root, outputRoot), sourceMediaHashesVerified: sourceHashesBefore.size }, null, 2));
