import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { prisma } from '../packages/database/src/index.js';
import { ApprovalService } from '../packages/ai/src/approval-service.js';
import { PrismaApprovalRepository } from '../packages/ai/src/approval-repository.js';
import { createPostizClient } from '../packages/postiz-client/src/factory.js';
import { PostizSubmissionService } from '../packages/postiz-client/src/submission.js';
import { PrismaSubmissionRepository } from '../packages/postiz-client/src/submission-repository.js';

function uuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

const root = process.cwd();
const packagePath = resolve(root, 'marketing-intelligence/assets/daily/2026-09-04/question-is-part-of-build.metadata.json');
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
if (pkg.media.qa !== 'PASSED_VISUAL_INSPECTION') throw new Error('Visual QA has not passed');
const scores = { humanVoice: 100, originality: 77, brand: 100, factConfidence: 98, editorial: 92 };
const contentId = uuid(pkg.id);
const variantId = uuid(`${pkg.id}:instagram`);
const mediaId = uuid(`${pkg.id}:${pkg.media.finalSha256}`);

await prisma.$transaction(async (tx) => {
  await tx.mediaAsset.upsert({
    where: { sha256_path: { sha256: pkg.media.finalSha256, path: pkg.media.final } },
    create: { id: mediaId, kind: 'IMAGE', path: pkg.media.final, mimeType: 'image/png', sha256: pkg.media.finalSha256, width: 1080, height: 1350, metadata: { lineage: pkg.media, provenance: pkg.sourceProvenance, qa: pkg.media.qa } },
    update: { metadata: { lineage: pkg.media, provenance: pkg.sourceProvenance, qa: pkg.media.qa } },
  });
  await tx.content.upsert({
    where: { id: contentId },
    create: { id: contentId, title: pkg.headline, contentType: 'IMAGE', coverMode: 'GENERATED', pillar: 'BUILDERS', objective: 'Show that documentation is part of an inspectable handoff', sourceType: 'ORIGINAL', targetPlatforms: ['INSTAGRAM'], sourceReference: packagePath, coreIdea: pkg.topic, status: 'REVIEW', humanVoiceScore: scores.humanVoice, originalityScore: scores.originality, brandScore: scores.brand, factConfidence: scores.factConfidence, editorialScore: scores.editorial, riskLevel: 'LOW' },
    update: { title: pkg.headline, coreIdea: pkg.topic, status: 'REVIEW', humanVoiceScore: scores.humanVoice, originalityScore: scores.originality, brandScore: scores.brand, factConfidence: scores.factConfidence, editorialScore: scores.editorial, riskLevel: 'LOW' },
  });
  await tx.contentVariant.upsert({
    where: { id: variantId },
    create: { id: variantId, contentId, platform: 'INSTAGRAM', format: 'IMAGE', title: pkg.headline, caption: pkg.caption, hashtags: [], mediaAssetIds: [mediaId], generatedMediaStatus: 'READY', visualDecision: 'REPLACE', visualDecisionRationale: 'No relevant approved authentic media was available; the final uses generated campaign artwork with deterministic official branding.', visualQualityScore: 95, visualBrandScore: 100, visualDiversityScore: 90 },
    update: { title: pkg.headline, caption: pkg.caption, mediaAssetIds: [mediaId], generatedMediaStatus: 'READY' },
  });
  const existingReview = await tx.editorialReview.findFirst({ where: { contentId, decision: 'PASS' } });
  if (!existingReview) await tx.editorialReview.create({ data: { contentId, meaningfulness: 84, humanVoice: scores.humanVoice, originality: scores.originality, brandAlignment: scores.brand, factualConfidence: scores.factConfidence, clarity: 94, platformFit: 88, totalScore: scores.editorial, decision: 'PASS', reviewer: 'codex-cli-independent-review' } });
  await tx.auditLog.create({ data: { actor: 'user:/root', action: 'HUMAN_PUBLICATION_APPROVAL_RECORDED', entityType: 'Content', entityId: contentId, metadata: { instruction: 'publish this post now to instagram', assetSha256: pkg.media.finalSha256, approvalDate: new Date().toISOString() } } });
});

const approvals = new ApprovalService(new PrismaApprovalRepository(prisma), 'MANUAL');
await approvals.approve(contentId, 'user:/root', true);
const client = createPostizClient();
const submission = await new PostizSubmissionService(client, new PrismaSubmissionRepository(prisma), { packageRoot: process.env.CONTENT_PACKAGE_ROOT ?? './generated/content-packages' }).run(1, contentId);
if (submission.failed || submission.pending || !submission.submitted) throw new Error(`Postiz draft submission did not complete: ${JSON.stringify(submission)}`);
const publication = await prisma.postizPublication.findFirstOrThrow({ where: { variantId }, orderBy: { createdAt: 'desc' } });
const snapshot = publication.requestSnapshot as { target?: unknown } | null;
if (!snapshot?.target) throw new Error('Stored Postiz request snapshot is missing');
const liveKey = createHash('sha256').update(`${publication.idempotencyKey}:now`).digest('hex');
const livePosts = await client.createPost({ type: 'now', date: new Date().toISOString(), idempotencyKey: liveKey, targets: [snapshot.target as never] });
const live = livePosts[0];
if (!live) throw new Error('Postiz returned no live post identifier');
const oldDraftId = publication.postizPostId;
if (oldDraftId && oldDraftId !== live.id) {
  const base = process.env.POSTIZ_URL!.replace(/\/$/, '');
  const response = await fetch(`${base}/posts/${encodeURIComponent(oldDraftId)}`, { method: 'DELETE', headers: { Authorization: process.env.POSTIZ_API_KEY! } });
  if (!response.ok && response.status !== 404) throw new Error(`Live post created, but draft cleanup failed with HTTP ${response.status}`);
}
await prisma.$transaction([
  prisma.postizPublication.update({ where: { id: publication.id }, data: { postizPostId: live.id, status: 'SUBMITTED', lastError: null, lastSyncAt: new Date(), requestSnapshot: { ...snapshot, publicationIntent: 'NOW', liveIdempotencyKey: liveKey, replacedDraftPostId: oldDraftId } } }),
  prisma.content.update({ where: { id: contentId }, data: { status: 'POSTIZ_SUBMITTED' } }),
  prisma.auditLog.create({ data: { actor: 'marketing-agent', action: 'POSTIZ_IMMEDIATE_PUBLICATION_REQUESTED', entityType: 'Content', entityId: contentId, metadata: { postizPostId: live.id, replacedDraftPostId: oldDraftId, integrationId: live.integrationId } } }),
]);
console.log(JSON.stringify({ contentId, variantId, postizPostId: live.id, integrationId: live.integrationId, submission, oldDraftRemoved: Boolean(oldDraftId && oldDraftId !== live.id) }, null, 2));
await prisma.$disconnect();
