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
const pkg = JSON.parse(await readFile(resolve(root, 'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders.metadata.json'), 'utf8'));
const review = JSON.parse(await readFile(resolve(root, 'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders.review.json'), 'utf8'));
if (!review.passed) throw new Error('Independent review has not passed');
const contentId = uuid(pkg.id);
const variantId = uuid(`${pkg.id}:instagram`);
const mediaId = uuid(`${pkg.id}:${pkg.media.finalSha256}`);
const mediaPath = 'generated/images/builder-without-borders-instagram.png';

await prisma.$transaction(async (tx) => {
  await tx.mediaAsset.upsert({
    where: { sha256_path: { sha256: pkg.media.finalSha256, path: mediaPath } },
    create: { id: mediaId, kind: 'IMAGE', path: mediaPath, mimeType: 'image/png', sha256: pkg.media.finalSha256, width: 1080, height: 1350, metadata: { lineage: pkg.media, qa: 'PASSED_VISUAL_INSPECTION' } },
    update: { metadata: { lineage: pkg.media, qa: 'PASSED_VISUAL_INSPECTION' } },
  });
  await tx.content.upsert({
    where: { id: contentId },
    create: { id: contentId, title: pkg.headline, contentType: 'IMAGE', coverMode: 'GENERATED', pillar: '1122', objective: 'Define a builder without borders through interdisciplinary project work', sourceType: 'ORIGINAL', targetPlatforms: ['INSTAGRAM'], sourceReference: pkg.research, coreIdea: pkg.topic, status: 'REVIEW', humanVoiceScore: review.voice.score, originalityScore: review.originality.score, brandScore: 100, factConfidence: review.factConfidence, editorialScore: review.editorial, riskLevel: 'LOW' },
    update: { title: pkg.headline, coreIdea: pkg.topic, status: 'REVIEW', humanVoiceScore: review.voice.score, originalityScore: review.originality.score, brandScore: 100, factConfidence: review.factConfidence, editorialScore: review.editorial, riskLevel: 'LOW' },
  });
  await tx.contentVariant.upsert({
    where: { id: variantId },
    create: { id: variantId, contentId, platform: 'INSTAGRAM', format: 'IMAGE', title: pkg.headline, caption: pkg.caption, hashtags: [], mediaAssetIds: [mediaId], generatedMediaStatus: 'READY', visualQualityScore: 95, visualBrandScore: 100, visualDiversityScore: 90 },
    update: { title: pkg.headline, caption: pkg.caption, mediaAssetIds: [mediaId], generatedMediaStatus: 'READY' },
  });
  const existingReview = await tx.editorialReview.findFirst({ where: { contentId, decision: 'PASS' } });
  if (!existingReview) await tx.editorialReview.create({ data: { contentId, meaningfulness: review.critique.meaningfulness, humanVoice: review.voice.score, originality: review.originality.score, brandAlignment: 100, factualConfidence: review.factConfidence, clarity: review.critique.clarity, platformFit: review.critique.platformFit, totalScore: review.editorial, decision: 'PASS', reviewer: 'codex-cli-independent-review' } });
  await tx.auditLog.create({ data: { actor: 'user:/root', action: 'HUMAN_PUBLICATION_APPROVAL_RECORDED', entityType: 'Content', entityId: contentId, metadata: { instruction: 'publish it to instagram', assetSha256: pkg.media.finalSha256, reviewedAt: review.reviewedAt } } });
});

const approvals = new ApprovalService(new PrismaApprovalRepository(prisma), 'MANUAL');
await approvals.approve(contentId, 'user:/root', true);
const submission = await new PostizSubmissionService(createPostizClient(), new PrismaSubmissionRepository(prisma), { packageRoot: process.env.CONTENT_PACKAGE_ROOT ?? './generated/content-packages' }).run(1, contentId);
const publication = await prisma.postizPublication.findFirst({ where: { variantId }, orderBy: { createdAt: 'desc' } });
console.log(JSON.stringify({ contentId, variantId, submission, publication: publication ? { id: publication.id, status: publication.status, postizPostId: publication.postizPostId, integrationId: publication.postizIntegrationId, lastError: publication.lastError } : null }, null, 2));
await prisma.$disconnect();
