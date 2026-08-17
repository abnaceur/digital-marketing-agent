import './load-env.js';
import { HttpPostizClient } from '../packages/postiz-client/src/http-client.js';

const wanted = new Map([
  ['instagram', 'Instagram integration'],
  ['instagram-standalone', 'Instagram integration'],
  ['linkedin', 'LinkedIn integration'],
  ['linkedin-page', 'LinkedIn integration'],
  ['youtube', 'YouTube integration'],
  ['x', 'X integration'],
]);

if (!process.env.POSTIZ_URL || !process.env.POSTIZ_API_KEY) {
  console.info('Postiz API             SKIP (not configured)');
  process.exit(0);
}

try {
  const client = new HttpPostizClient({
    baseUrl: process.env.POSTIZ_URL,
    apiKey: process.env.POSTIZ_API_KEY,
    timeoutMs: Number(process.env.POSTIZ_TIMEOUT_MS ?? 15_000),
  });
  const connected = await client.isConnected();
  console.info(`Postiz API             ${connected ? 'PASS' : 'FAIL'}`);
  const integrations = await client.getIntegrations();
  if (process.env.POSTIZ_ORGANIZATION_ID) console.info('Organization           PASS');
  const reported = new Set<string>();
  for (const integration of integrations) {
    const label = wanted.get(integration.identifier);
    if (!label || reported.has(label)) continue;
    console.info(`${label.padEnd(23)} ${integration.disabled ? 'FAIL (disabled)' : 'PASS'}`);
    reported.add(label);
  }
  process.exitCode = connected ? 0 : 1;
} catch (error) {
  console.error('Postiz API             FAIL');
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
