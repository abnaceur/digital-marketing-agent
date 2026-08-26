import './load-env.js';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { loadAndValidateBrandConfig } from '../packages/media/src/brand-config.js';
import { parseResearchSources } from '../packages/research/src/config.js';
import { loadInternalContentSeeds } from '../packages/strategy/src/content-seeds.js';

const production = process.argv.includes('--production');
const issues: string[] = [];

required('MARKETING_DATABASE_URL');
required('ADMIN_API_TOKEN');
await verifyCodexAuthentication();

if (!['MANUAL', 'AUTO_SAFE'].includes(process.env.APPROVAL_MODE ?? '')) {
  issues.push('APPROVAL_MODE must be MANUAL or AUTO_SAFE');
}
if (process.env.APPROVAL_MODE === 'AUTO_SAFE' && process.env.AUTO_PUBLISH_ENABLED !== 'true') {
  issues.push('AUTO_PUBLISH_ENABLED must be true when APPROVAL_MODE=AUTO_SAFE');
}
if (!['true', 'false'].includes(process.env.POSTIZ_SUBMISSION_ENABLED ?? '')) {
  issues.push('POSTIZ_SUBMISSION_ENABLED must be true or false');
}
if (process.env.POSTIZ_SUBMISSION_ENABLED === 'true') {
  required('POSTIZ_URL');
  required('POSTIZ_API_KEY');
}
if (production) {
  if (process.env.NODE_ENV !== 'production') issues.push('NODE_ENV must be production');
  if (process.env.POSTIZ_DISABLE_REGISTRATION !== 'true') {
    issues.push('POSTIZ_DISABLE_REGISTRATION must be true in production');
  }
  if (process.env.POSTIZ_NOT_SECURED === 'true') {
    issues.push('POSTIZ_NOT_SECURED must not be true in production');
  }
  for (const key of ['POSTIZ_MAIN_URL', 'POSTIZ_URL'] as const) {
    const value = process.env[key];
    const privatePostizUrl = key === 'POSTIZ_URL' && value?.startsWith('http://postiz:5000/');
    if (value && !value.startsWith('https://') && !privatePostizUrl) {
      issues.push(`${key} must use HTTPS in production`);
    }
  }
}

const sources = parseResearchSources();
if (sources.length < 3) issues.push('At least three research feeds are required');
const seeds = await loadInternalContentSeeds();
if (seeds.length < 3) issues.push('At least three internal content seeds are required');

const brand = await loadAndValidateBrandConfig();
if (!brand.ready) issues.push(...brand.issues);
if (brand.ready) {
  const logoHash = createHash('sha256')
    .update(await readFile(brand.config.logoPath))
    .digest('hex');
  if (logoHash !== '82f1cbfa03051847e0a21f4c628df41ce6e02676a06dd58849df4e9bfaaf7186') {
    issues.push('The canonical 1122 logo checksum does not match brand/BRAND.md');
  }
}

if (issues.length) {
  for (const issue of [...new Set(issues)]) console.error(`CONFIG: FAIL: ${issue}`);
  process.exitCode = 1;
} else {
  console.info(
    `CONFIG: PASS (${production ? 'production' : 'development'}, ${sources.length} feeds, ${seeds.length} internal ideas, publishing ${process.env.POSTIZ_SUBMISSION_ENABLED === 'true' ? 'enabled' : 'disabled'})`,
  );
}

function required(key: string): void {
  if (!process.env[key]?.trim()) issues.push(`${key} is required`);
}

async function verifyCodexAuthentication(): Promise<void> {
  try {
    const { stdout, stderr } = await promisify(execFile)(
      process.env.CODEX_CLI_PATH?.trim() || 'codex',
      ['login', 'status'],
      { timeout: 30_000 },
    );
    if (!/logged in using chatgpt/i.test(`${stdout}\n${stderr}`)) {
      issues.push('Codex must use ChatGPT device authentication; run codex login --device-auth');
    }
  } catch {
    issues.push('Codex CLI device authentication is unavailable; run codex login --device-auth');
  }
}
