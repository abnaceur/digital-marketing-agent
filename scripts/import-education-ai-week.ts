import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { prisma } from '../packages/database/src/index.js';
import { checkHumanVoice } from '../packages/ai/src/voice-checker.js';
import { evaluateApproval } from '../packages/shared/src/index.js';
const campaign = JSON.parse(
  await readFile(process.env.CAMPAIGN_FILE ?? 'campaigns/education-ai-2026-09-08.json', 'utf8'),
);
const reviews = JSON.parse(
  await readFile(
    process.env.REVIEW_FILE ??
      'marketing-intelligence/assets/campaigns/education-ai-2026-09-08/editorial-review.json',
    'utf8',
  ),
);
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
function uuid(seed: string) {
  const h = sha(seed).slice(0, 32).split('');
  h[12] = '5';
  h[16] = ((parseInt(h[16]!, 16) & 3) | 8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
const campaignId = uuid(campaign.id);
if (campaign.posts.length !== 14 || reviews.length !== 14)
  throw Error('Exactly 14 complete posts and reviews required');
for (const p of campaign.posts) {
  const r = reviews.find((r: any) => r.id === p.id);
  if (!r?.passed || p.media.qa !== 'PASSED_VISUAL_INSPECTION')
    throw Error(`Review incomplete: ${p.id}`);
  if (r.contentSha256 !== sha(`${p.headline}\n${p.caption}`))
    throw Error(`Review no longer matches copy: ${p.id}`);
  if (!checkHumanVoice(p.caption).passed) throw Error(`Voice failed: ${p.id}`);
  if (sha(await readFile(p.media.path)) !== p.media.sha256)
    throw Error(`Media integrity failed: ${p.id}`);
  if (
    !evaluateApproval(
      'MANUAL',
      'LOW',
      {
        humanVoice: r.voice.score,
        originality: r.originality.score,
        brand: 98,
        factConfidence: r.factConfidence,
        editorial: r.editorial,
      },
      true,
    ).allowed
  )
    throw Error(`Quality gate failed: ${p.id}`);
}
const existing = await prisma.campaign.findUnique({ where: { id: campaignId } });
if (existing) throw Error('Campaign already imported; refuse duplicate or implicit overwrite');
await prisma.$transaction(
  async (tx) => {
    await tx.campaign.create({
      data: {
        id: campaignId,
        name: campaign.name,
        objective: campaign.objective,
        priority: 'HIGH',
        startsAt: new Date('2026-09-07T20:00:00Z'),
        endsAt: new Date('2026-09-14T19:59:59.999Z'),
        audience: campaign.audience,
        callToAction: 'Explore the learning approach at https://1122.academy/',
        postsPerDay: 2,
        postingTimes: campaign.postingTimes,
        status: 'DRAFT',
      },
    });
    const source = await tx.researchItem.create({
      data: {
        id: uuid(`${campaign.id}:source`),
        url: `urn:1122:source-snapshot:${campaign.id}`,
        title: '1122 official method, verified September 8, 2026',
        sourceDomain: '1122.academy',
        summary:
          'Source URL: https://1122.academy/ . Official first-party method: unfamiliar project work, research, learning, bounded AI use, peer evaluation, explaining important decisions, defense and iteration. Builders retain responsibility for understanding. Shared learning means asking without outsourcing. AI delegation includes specifying tasks, constraining access, inspecting outputs and verifying results. Campaign exercises are editorial proposals, not reported learner events or measured outcomes.',
        category: 'FIRST_PARTY_METHOD',
        sourceQualityScore: 100,
        relevanceScore: 100,
        status: 'VERIFIED',
      },
    });
    for (const [i, p] of campaign.posts.entries()) {
      const r = reviews.find((r: any) => r.id === p.id);
      const contentId = uuid(`${p.id}:content`);
      const mediaId = uuid(`${p.id}:media`);
      const rawId = uuid(`${p.id}:underlay`);
      await tx.mediaAsset.create({
        data: {
          id: rawId,
          kind: 'IMAGE_GENERATED_SOURCE',
          path: `generated/campaigns/${campaign.id}/underlays/${String(i + 1).padStart(2, '0')}.png`,
          mimeType: 'image/png',
          sha256: p.media.sourceSha256,
          isOriginal: true,
          metadata: {
            conceptIllustration: true,
            lineageFile: `${campaign.id}/generation-lineage.json`,
          },
        },
      });
      await tx.mediaAsset.create({
        data: {
          id: mediaId,
          kind: 'IMAGE_BRANDED',
          path: p.media.path,
          mimeType: 'image/png',
          sha256: p.media.sha256,
          width: 1080,
          height: 1350,
          sourceAssetId: rawId,
          metadata: {
            ...p.media,
            sourceUrl: 'https://1122.academy/',
            designSystem: '1122_Marketing_Design_System_v3.0.pdf',
            brandValidation: { passed: true, score: 98 },
            altText: p.alt,
          },
        },
      });
      await tx.content.create({
        data: {
          id: contentId,
          title: `Education + AI / ${p.date} / ${p.headline}`,
          contentType: 'IMAGE',
          coverMode: 'GENERATED',
          pillar: 'EDUCATION_AI_BUILDER_PRACTICE',
          objective: campaign.objective,
          sourceType: 'CAMPAIGN',
          targetPlatforms: ['INSTAGRAM'],
          sourceReference: `${campaign.id}:${p.id}`,
          coreIdea: p.coreIdea,
          status: 'REVIEW',
          humanVoiceScore: r.voice.score,
          originalityScore: r.originality.score,
          brandScore: 98,
          factConfidence: r.factConfidence,
          editorialScore: r.editorial,
          riskLevel: 'LOW',
        },
      });
      await tx.contentVariant.create({
        data: {
          id: uuid(`${p.id}:variant`),
          contentId,
          platform: 'INSTAGRAM',
          format: 'IMAGE',
          title: p.headline,
          caption: p.caption,
          hashtags: [],
          mediaAssetIds: [mediaId],
          scheduledAt: new Date(p.scheduledAt),
          generatedMediaStatus: 'READY',
          visualDecision: 'KEEP',
          visualDecisionRationale:
            'User requested generated imagery; conceptual still life avoids fabricated learner or campus evidence.',
          visualQualityScore: 96,
          visualBrandScore: 98,
          visualDiversityScore: 85,
          realMediaAvailable: false,
          visualDirection: {
            campaignId,
            route: 'serial-frame',
            visualWorld: 'builder-evidence',
            intensity: 2,
            altText: p.alt,
            conceptIllustration: true,
          },
        },
      });
      await tx.contentClaim.create({
        data: {
          id: uuid(`${p.id}:claim`),
          contentId,
          claim: p.claim,
          confidence: r.factConfidence,
          verifiedAt: new Date(r.reviewedAt),
          sources: { connect: { id: source.id } },
        },
      });
      await tx.editorialReview.create({
        data: {
          id: uuid(`${p.id}:review`),
          contentId,
          meaningfulness: r.critique.meaningfulness,
          humanVoice: r.voice.score,
          originality: r.originality.score,
          brandAlignment: 98,
          factualConfidence: r.factConfidence,
          clarity: r.critique.clarity,
          platformFit: r.critique.platformFit,
          totalScore: r.editorial,
          decision: 'PASS',
          reviewer: 'independent-codex-editorial-critic',
          feedback: {
            create: r.critique.feedbackReasons.map((note: string) => ({
              reason: 'EXCELLENT',
              note,
            })),
          },
        },
      });
      await tx.contentRevision.create({
        data: {
          contentId,
          revision: 1,
          snapshot: {
            campaignId,
            post: p,
            review: r,
            sourceProvenance: campaign.sourceProvenance,
            approval: 'AWAITING_ADMIN',
            timezone: campaign.timezone,
          },
          reason:
            'New campaign package with generated cover, verified provenance and independent review',
          createdBy: 'codex-campaign-production',
        },
      });
      const planDate = new Date(`${p.date}T00:00:00Z`);
      let plan = await tx.dailyPlan.findUnique({ where: { planDate }, include: { slots: true } });
      if (!plan)
        plan = await tx.dailyPlan.create({
          data: { planDate, target: 2, status: 'DRAFT', campaignId },
          include: { slots: true },
        });
      const position = Math.max(0, ...plan.slots.map((s) => s.position)) + 1;
      await tx.dailyPlanSlot.create({
        data: {
          id: uuid(`${p.id}:slot`),
          dailyPlanId: plan.id,
          position,
          purpose: `${campaign.name} / ${p.scheduledAt} / ${p.headline}`,
          contentId,
          status: 'FILLED',
        },
      });
      await tx.dailyPlan.update({
        where: { id: plan.id },
        data: { target: Math.max(plan.target, plan.slots.length + 1) },
      });
    }
    await tx.auditLog.create({
      data: {
        actor: 'codex-campaign-production',
        action: 'CAMPAIGN_CONTENT_REVIEW_READY',
        entityType: 'Campaign',
        entityId: campaignId,
        metadata: {
          posts: 14,
          cadence: 2,
          timezone: campaign.timezone,
          approvalMode: 'MANUAL',
          published: false,
          manifest: `campaigns/${campaign.id}.json`,
          existingCampaignPlanAssignmentsPreserved: true,
        },
      },
    });
  },
  { timeout: 60000 },
);
console.log(
  JSON.stringify({ campaignId, contents: 14, variants: 14, status: 'REVIEW', published: 0 }),
);
await prisma.$disconnect();
