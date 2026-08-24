import { DryRunPostizClient } from './dry-run-client.js';
import { HttpPostizClient } from './http-client.js';
import type { PostizClient } from './types.js';

export function createPostizClient(env: NodeJS.ProcessEnv = process.env): PostizClient {
  if (env.POSTIZ_SUBMISSION_ENABLED !== 'true') return new DryRunPostizClient();
  if (env.APPROVAL_MODE !== 'MANUAL') {
    throw new Error('V0.1 live submission requires APPROVAL_MODE=MANUAL');
  }
  if (!env.POSTIZ_URL || !env.POSTIZ_API_KEY) {
    throw new Error('POSTIZ_URL and POSTIZ_API_KEY are required for live submission');
  }
  return new HttpPostizClient({
    baseUrl: env.POSTIZ_URL,
    apiKey: env.POSTIZ_API_KEY,
    timeoutMs: Number(env.POSTIZ_TIMEOUT_MS ?? 15_000),
  });
}

/**
 * Creates a client for read-only connection and integration checks. Unlike the
 * publishing client, this may use Postiz credentials while submission is disabled.
 */
export function createPostizReadClient(env: NodeJS.ProcessEnv = process.env): PostizClient {
  if (!env.POSTIZ_URL || !env.POSTIZ_API_KEY) return new DryRunPostizClient();
  return new HttpPostizClient({
    baseUrl: env.POSTIZ_URL,
    apiKey: env.POSTIZ_API_KEY,
    timeoutMs: Number(env.POSTIZ_TIMEOUT_MS ?? 15_000),
  });
}
