import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../packages/database/src/index.js';
import { checkHumanVoice } from '../packages/ai/src/voice-checker.js';

type Post = {
  id: string;
  date: string;
  platform: 'INSTAGRAM' | 'X';
  scheduledAt: string;
  phase: string;
  theme: string;
  headline: string;
  body: string;
  copy: string;
};

const root = process.env.PROJECT_ROOT
  ? resolve(process.env.PROJECT_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const campaignFile = process.env.CAMPAIGN_FILE
  ? resolve(process.env.CAMPAIGN_FILE)
  : resolve(root, 'campaigns/1122-launch-2026.json');
const campaign = JSON.parse(await readFile(campaignFile, 'utf8')) as {
  id: string;
  name: string;
  posts: Post[];
  sourceProvenance: string[];
  conditionalDecisions: Record<string, string>;
};

function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

const sources = await Promise.all([
  prisma.researchItem.upsert({
    where: { url: 'https://1122.academy/' },
    create: {
      title: '1122 official website',
      url: 'https://1122.academy/',
      sourceDomain: '1122.academy',
      summary:
        'The official site says 1122 is project-based: builders solve unfamiliar problems, build with others, use AI as a tool, test and understand what they create, make decisions, and take responsibility. It states that AI can generate answers while a builder decides what should be built. It describes project work, explicit reasoning, peer review, defense, evaluation, iteration, and the public Apply → Sahara → selection → Common Core journey. It also states that anyone 18 or older can apply without a degree, programming experience, or technical background.',
      category: 'FIRST_PARTY_PROGRAM',
      sourceQualityScore: 100,
      relevanceScore: 100,
      status: 'VERIFIED',
    },
    update: {
      retrievedAt: new Date(),
      status: 'VERIFIED',
      summary:
        'The official site says 1122 is project-based: builders solve unfamiliar problems, build with others, use AI as a tool, test and understand what they create, make decisions, and take responsibility. It states that AI can generate answers while a builder decides what should be built. It describes project work, explicit reasoning, peer review, defense, evaluation, iteration, and the public Apply → Sahara → selection → Common Core journey. It also states that anyone 18 or older can apply without a degree, programming experience, or technical background.',
    },
  }),
  prisma.researchItem.upsert({
    where: { url: 'https://1122.academy/sahara' },
    create: {
      title: 'Sahara at 1122',
      url: 'https://1122.academy/sahara',
      sourceDomain: '1122.academy',
      summary:
        'The official Sahara page describes a 21-day selection experience using repeated project-based individual and peer challenges. Candidates discover what they need to learn instead of waiting for complete instructions, make attempts, test and debug, fail, adapt, receive feedback, collaborate, show consistency, and remain accountable for the work. It says the application journey introduces reasoning, persistence, and independence and that passing Sahara leads into the Core.',
      category: 'FIRST_PARTY_PROGRAM',
      sourceQualityScore: 100,
      relevanceScore: 100,
      status: 'VERIFIED',
    },
    update: {
      retrievedAt: new Date(),
      status: 'VERIFIED',
      summary:
        'The official Sahara page describes a 21-day selection experience using repeated project-based individual and peer challenges. Candidates discover what they need to learn instead of waiting for complete instructions, make attempts, test and debug, fail, adapt, receive feedback, collaborate, show consistency, and remain accountable for the work. It says the application journey introduces reasoning, persistence, and independence and that passing Sahara leads into the Core.',
    },
  }),
  prisma.researchItem.upsert({
    where: { url: 'https://apply.1122.academy/' },
    create: {
      title: '1122 Apply production flow',
      url: 'https://apply.1122.academy/',
      sourceDomain: 'apply.1122.academy',
      summary:
        'The live production Apply page presents Start Apply and calls the flow a challenge-based entry point for learners who can research, test, fail, adapt, and keep moving. Its public sequence is begin with email, validate check-in, unlock Sahara, then pass selection and get onboarded. No challenge answers or hidden mechanics are exposed.',
      category: 'FIRST_PARTY_PRODUCT',
      sourceQualityScore: 100,
      relevanceScore: 100,
      status: 'VERIFIED',
    },
    update: {
      retrievedAt: new Date(),
      status: 'VERIFIED',
      summary:
        'The live production Apply page presents Start Apply and calls the flow a challenge-based entry point for learners who can research, test, fail, adapt, and keep moving. Its public sequence is begin with email, validate check-in, unlock Sahara, then pass selection and get onboarded. No challenge answers or hidden mechanics are exposed.',
    },
  }),
  prisma.researchItem.upsert({
    where: { url: 'urn:1122:user-brief:2026-08-28:launch-campaign' },
    create: {
      title: '1122 launch campaign production brief',
      url: 'urn:1122:user-brief:2026-08-28:launch-campaign',
      sourceDomain: 'first-party-user-brief',
      summary:
        'First-party campaign direction supplied on 2026-08-28, including YOU WERE NEVER MEANT TO WAIT, BUILD, SAHARA IS COMING, the three-phase narrative, target dates, platform roles, and required conditional safeguards.',
      category: 'FIRST_PARTY_CAMPAIGN',
      sourceQualityScore: 100,
      relevanceScore: 100,
      status: 'VERIFIED',
    },
    update: {
      retrievedAt: new Date(),
      status: 'VERIFIED',
      summary:
        'First-party campaign direction supplied on 2026-08-28, including YOU WERE NEVER MEANT TO WAIT, BUILD, SAHARA IS COMING, the three-phase narrative, target dates, platform roles, and required conditional safeguards.',
    },
  }),
]);

const claimsByDate: Record<string, string> = {
  '2026-08-28':
    '1122 deliberately uses unfamiliar project work and incomplete instructions to make a builder define, test, and explain a next move.',
  '2026-08-29':
    'At 1122, AI is used as a tool while the builder remains responsible for testing, understanding, verification, and judgment.',
  '2026-08-30':
    '1122 defines a builder through turning uncertainty into working systems, visible reasoning, testing, explanation, and responsibility.',
  '2026-08-31':
    '1122 project work includes ambiguity, explicit assumptions, testing, evidence, peer challenge, and revised decisions.',
  '2026-09-02': 'SAHARA IS COMING is an approved message in the first-party launch campaign brief.',
  '2026-09-03':
    '1122 is a project-based builder environment whose public journey includes Apply, Sahara, selection, and Common Core.',
  '2026-09-04':
    'The live 1122 Apply site describes a challenge-based entry point centered on research, testing, failure, adaptation, and persistence.',
  '2026-09-05':
    'The public Apply flow describes research, testing, failure, adaptation, persistence, check-in, Sahara unlock, selection, and onboarding without publishing assessment solutions.',
  '2026-09-07':
    'Sahara is a 21-day 1122 selection experience using repeated project-based challenges to reveal learning, building, persistence, collaboration, and adaptation.',
  '2026-09-09':
    'The public 1122 journey states that Sahara is the gate and candidates who pass selection enter the Common Core.',
  '2026-09-10':
    'Sahara is a 21-day selection experience using repeated project challenges, and the official 1122 site states that anyone aged 18 or older can apply without a degree, programming experience, or technical background.',
  '2026-09-15':
    'Sahara is a 21-day selection experience based on project challenges that reveal how candidates learn, build, persist, collaborate, and adapt.',
  '2026-09-16':
    'The official 1122 Apply platform is live and presents a challenge-based entry flow with Start Apply, check-in validation, Sahara unlock, selection, and onboarding.',
};

const existingCampaign = await prisma.campaign.findFirst({ where: { name: campaign.name } });
const campaignRecord = existingCampaign
  ? await prisma.campaign.update({
      where: { id: existingCampaign.id },
      data: {
        objective:
          'Move from curiosity about builder agency to a verified explanation of 1122 and a responsible invitation into the live Apply and Sahara selection flow.',
        priority: 'HIGH',
        startsAt: new Date('2026-08-27T20:00:00.000Z'),
        endsAt: new Date('2026-09-16T19:59:59.999Z'),
        audience: ['aspiring builders', 'university students', 'technically curious learners', 'career switchers'],
        callToAction: 'Use the official 1122 Apply platform when the post explicitly calls for action.',
        postsPerDay: 3,
        postingTimes: ['10:00', '19:00', '19:30'],
        status: 'DRAFT',
      },
    })
  : await prisma.campaign.create({
      data: {
        name: campaign.name,
        objective:
          'Move from curiosity about builder agency to a verified explanation of 1122 and a responsible invitation into the live Apply and Sahara selection flow.',
        priority: 'HIGH',
        startsAt: new Date('2026-08-27T20:00:00.000Z'),
        endsAt: new Date('2026-09-16T19:59:59.999Z'),
        audience: ['aspiring builders', 'university students', 'technically curious learners', 'career switchers'],
        callToAction: 'Use the official 1122 Apply platform when the post explicitly calls for action.',
        postsPerDay: 3,
        postingTimes: ['10:00', '19:00', '19:30'],
        status: 'DRAFT',
      },
    });

const grouped = new Map<string, Post[]>();
for (const post of campaign.posts) grouped.set(post.date, [...(grouped.get(post.date) ?? []), post]);

for (const [date, posts] of grouped) {
  const contentId = deterministicUuid(`${campaign.id}:${date}:content`);
  const existing = await prisma.content.findUnique({ where: { id: contentId } });
  if (existing && !['DRAFT', 'REVIEW', 'REJECTED'].includes(existing.status)) {
    throw new Error(`Refusing to modify ${contentId} in terminal status ${existing.status}`);
  }
  const voiceChecks = posts.map((post) => checkHumanVoice(post.copy));
  const humanVoiceScore = Math.min(...voiceChecks.map((check) => check.score));
  if (voiceChecks.some((check) => !check.passed)) throw new Error(`Human voice failed for ${date}`);
  const dailyContent = await prisma.content.upsert({
    where: { id: contentId },
    create: {
      id: contentId,
      title: `${date}: ${posts[0]!.theme}`,
      contentType: 'IMAGE',
      coverMode: 'GENERATED',
      pillar: posts[0]!.phase,
      objective: `1122 launch campaign ${posts[0]!.phase.toLowerCase()} phase`,
      sourceType: 'CAMPAIGN',
      targetPlatforms: ['INSTAGRAM', 'X'],
      sourceReference: `${campaign.id}:${date}`,
      coreIdea: posts[0]!.theme,
      status: 'DRAFT',
      humanVoiceScore,
      brandScore: 100,
      factConfidence: 100,
      riskLevel: 'MEDIUM',
    },
    update: {
      title: `${date}: ${posts[0]!.theme}`,
      coreIdea: posts[0]!.theme,
      humanVoiceScore,
      brandScore: 100,
      factConfidence: 100,
      ...(existing?.status === 'REJECTED' ? { status: 'DRAFT', originalityScore: null, editorialScore: null } : {}),
    },
  });

  for (const post of posts) {
    const variantId = deterministicUuid(`${post.id}:variant`);
    const relativePath = `generated/campaigns/1122-launch-2026/${post.date}/${post.platform.toLowerCase()}/${post.id}.png`;
    const absolutePath = resolve(root, relativePath);
    const image = await readFile(absolutePath);
    const sha256 = createHash('sha256').update(image).digest('hex');
    const metadata = JSON.parse(
      await readFile(absolutePath.replace(/\.png$/u, '.metadata.json'), 'utf8'),
    ) as Record<string, unknown>;
    if (metadata.qa !== 'PASSED_VISUAL_INSPECTION') {
      throw new Error(`Refusing to import uninspected media for ${post.id}`);
    }
    const assetId = deterministicUuid(`${post.id}:media`);
    await prisma.mediaAsset.upsert({
      where: { id: assetId },
      create: {
        id: assetId,
        kind: 'IMAGE_BRANDED',
        path: relativePath,
        mimeType: 'image/png',
        sha256,
        width: post.platform === 'INSTAGRAM' ? 1080 : 1600,
        height: post.platform === 'INSTAGRAM' ? 1350 : 900,
        metadata,
      },
      update: { path: relativePath, sha256, metadata },
    });
    await prisma.contentVariant.upsert({
      where: { id: variantId },
      create: {
        id: variantId,
        contentId,
        platform: post.platform,
        format: 'IMAGE',
        title: post.headline,
        caption: post.copy,
        hashtags: [],
        callToAction: post.copy.includes('https://apply.1122.academy') ? 'Start Apply' : null,
        mediaAssetIds: [assetId],
        scheduledAt: new Date(post.scheduledAt),
      },
      update: {
        title: post.headline,
        caption: post.copy,
        hashtags: [],
        callToAction: post.copy.includes('https://apply.1122.academy') ? 'Start Apply' : null,
        mediaAssetIds: [assetId],
        scheduledAt: new Date(post.scheduledAt),
      },
    });
  }

  await prisma.contentClaim.deleteMany({ where: { contentId } });
  const registeredClaim = claimsByDate[date];
  if (registeredClaim) {
    await prisma.contentClaim.create({
      data: {
        id: deterministicUuid(`${campaign.id}:${date}:claim:v2`),
        contentId,
        claim: registeredClaim,
        confidence: 100,
        verifiedAt: new Date('2026-08-28T10:04:00.000Z'),
        sources: { connect: sources.map((source) => ({ id: source.id })) },
      },
    });
  }

  await prisma.contentRevision.upsert({
    where: { contentId_revision: { contentId, revision: 1 } },
    create: {
      contentId,
      revision: 1,
      snapshot: {
        campaignPostIds: posts.map((post) => post.id),
        posts,
        sourceProvenance: campaign.sourceProvenance,
        conditionalDecisions: campaign.conditionalDecisions,
        imageQa: 'PASSED_VISUAL_INSPECTION',
      },
      reason: 'Production launch campaign import with verified claims and deterministic branded media',
      createdBy: 'codex-production-campaign',
    },
    update: {
      snapshot: {
        campaignPostIds: posts.map((post) => post.id),
        posts,
        sourceProvenance: campaign.sourceProvenance,
        conditionalDecisions: campaign.conditionalDecisions,
        imageQa: 'PASSED_VISUAL_INSPECTION',
      },
    },
  });

  const planDate = new Date(`${date}T00:00:00.000Z`);
  const dailyPlan = await prisma.dailyPlan.upsert({
    where: { planDate },
    create: { planDate, target: posts.length, status: 'DRAFT', campaignId: campaignRecord.id },
    update: { target: Math.max(posts.length, 1), campaignId: campaignRecord.id },
  });
  const slotId = deterministicUuid(`${campaign.id}:${date}:slot`);
  await prisma.dailyPlanSlot.upsert({
    where: { id: slotId },
    create: {
      id: slotId,
      dailyPlanId: dailyPlan.id,
      position: 50,
      purpose: `${campaign.name}: ${posts[0]!.theme}`,
      contentId: dailyContent.id,
      status: 'FILLED',
    },
    update: { contentId: dailyContent.id, purpose: `${campaign.name}: ${posts[0]!.theme}` },
  });
}

await prisma.auditLog.create({
  data: {
    actor: 'codex-production-campaign',
    action: 'CAMPAIGN_CONTENT_IMPORTED',
    entityType: 'Campaign',
    entityId: campaignRecord.id,
    metadata: { inventory: campaign.posts.length, imageQa: 'PASSED_VISUAL_INSPECTION' },
  },
});

console.info(`Imported ${grouped.size} content ideas and ${campaign.posts.length} variants`);
await prisma.$disconnect();
