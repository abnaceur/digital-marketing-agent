import { createHash } from 'node:crypto';
import { prisma } from '../packages/database/src/index.js';
import { createPostizClient } from '../packages/postiz-client/src/factory.js';

const contentId = '645a1e95-75ca-5ba8-985f-4deaee72325c';
const publication = await prisma.postizPublication.findFirstOrThrow({
  where: { variant: { contentId } },
  include: { variant: true },
  orderBy: { createdAt: 'desc' },
});
const snapshot = publication.requestSnapshot as { target?: unknown } | null;
if (!snapshot?.target) throw new Error('Stored Postiz request snapshot is missing');
const client = createPostizClient();
const liveKey = createHash('sha256').update(`${publication.idempotencyKey}:now`).digest('hex');
const posts = await client.createPost({
  type: 'now',
  date: new Date().toISOString(),
  idempotencyKey: liveKey,
  targets: [snapshot.target as never],
});
const live = posts[0];
if (!live) throw new Error('Postiz returned no live post identifier');

const base = process.env.POSTIZ_URL!.replace(/\/$/, '');
const oldDraftId = publication.postizPostId;
if (oldDraftId && oldDraftId !== live.id) {
  const response = await fetch(`${base}/posts/${encodeURIComponent(oldDraftId)}`, {
    method: 'DELETE',
    headers: { Authorization: process.env.POSTIZ_API_KEY! },
  });
  if (!response.ok && response.status !== 404) throw new Error(`Live post created, but old draft cleanup failed with HTTP ${response.status}`);
}
await prisma.$transaction([
  prisma.postizPublication.update({ where: { id: publication.id }, data: { postizPostId: live.id, status: 'SUBMITTED', lastError: null, requestSnapshot: { ...snapshot, publicationIntent: 'NOW', liveIdempotencyKey: liveKey, replacedDraftPostId: oldDraftId } } }),
  prisma.content.update({ where: { id: contentId }, data: { status: 'POSTIZ_SUBMITTED' } }),
  prisma.auditLog.create({ data: { actor: 'marketing-agent', action: 'POSTIZ_IMMEDIATE_PUBLICATION_REQUESTED', entityType: 'Content', entityId: contentId, metadata: { postizPostId: live.id, replacedDraftPostId: oldDraftId, integrationId: live.integrationId } } }),
]);
console.log(JSON.stringify({ contentId, postizPostId: live.id, integrationId: live.integrationId, oldDraftRemoved: Boolean(oldDraftId && oldDraftId !== live.id) }, null, 2));
await prisma.$disconnect();
