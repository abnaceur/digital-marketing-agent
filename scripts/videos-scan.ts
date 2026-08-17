import './load-env.js';
import { scanAndIngestVideoInbox } from '../apps/worker/src/video-inbox.js';
import { prisma } from '../packages/database/src/index.js';

const interval = Number(process.env.VIDEO_STABLE_INTERVAL_MS ?? 30_000);
let result = await scanAndIngestVideoInbox();
if (result.stable === 0 && result.observed > 0 && interval > 0) {
  await new Promise((resolveWait) => setTimeout(resolveWait, interval));
  result = await scanAndIngestVideoInbox();
}
console.info(
  `Video inbox scan: PASS (${result.discovered} discovered, ${result.duplicate} duplicate, ${result.rejected} rejected)`,
);
await prisma.$disconnect();
