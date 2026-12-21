import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import {
  CodexEditorialCriticModel,
  CodexFactCheckModel,
  LocalHashEmbeddingProvider,
  calculateOriginality,
  checkHumanVoice,
} from '../packages/ai/src/index.js';
import { scoreEditorial } from '../packages/shared/src/index.js';
const file = process.env.CAMPAIGN_FILE ?? 'campaigns/education-ai-2026-09-08.json';
const campaign = JSON.parse(await readFile(file, 'utf8'));
const recent = JSON.parse(
  await readFile(process.env.RECENT_FILE ?? '/tmp/edai-recent.json', 'utf8'),
);
const memory = recent.map((p: any) => ({
  contentId: p.id,
  text: [p.title, ...p.variants.map((v: any) => v.caption)].filter(Boolean).join('\n'),
}));
const embeddings = new LocalHashEmbeddingProvider();
const postTexts = campaign.posts.map((p: any) => `${p.headline}\n${p.caption}`);
const all = [
  ...memory,
  ...campaign.posts.map((p: any, i: number) => ({ contentId: p.id, text: postTexts[i] })),
];
const vectors = await embeddings.embed(all.map((p: any) => p.text));
const reviewPath =
  process.env.REVIEW_FILE ??
  'marketing-intelligence/assets/campaigns/education-ai-2026-09-08/editorial-review.json';
const selected = process.env.REVIEW_IDS?.split(',');
const results: any[] = selected ? JSON.parse(await readFile(reviewPath, 'utf8')) : [];
for (const [i, p] of campaign.posts.entries()) {
  if (selected && !selected.includes(p.id)) continue;
  const text = postTexts[i];
  const originality = calculateOriginality(
    text,
    vectors[memory.length + i]!,
    all.flatMap((a: any, j: number) =>
      a.contentId === p.id ? [] : [{ ...a, vector: vectors[j] }],
    ),
  );
  const voice = checkHumanVoice(text);
  const candidate = {
    id: randomUUID(),
    title: p.headline,
    coreIdea: p.coreIdea,
    originalityScore: originality.score,
    brandScore: 98,
    variants: [{ platform: 'INSTAGRAM', title: p.headline, caption: p.caption }],
    claims: [
      {
        id: randomUUID(),
        claim: p.claim,
        confidence: 98,
        sources: [
          {
            id: randomUUID(),
            title: '1122 official method, verified September 8, 2026',
            url: 'https://1122.academy/',
            summary:
              '1122 is a project-based environment: unfamiliar problems, research, AI as a tool, peer evaluation, defense and iteration. Builders explain important decisions and remain responsible for understanding. Shared learning means asking without outsourcing. AI delegation includes specifying tasks, constraining access, inspecting output and verification. Projects create the need to learn. These exercises are editorial suggestions, not reported program events or measured outcomes.',
            status: 'VERIFIED',
          },
        ],
      },
    ],
  };
  const [critique, facts] = await Promise.all([
    new CodexEditorialCriticModel().critique(candidate),
    new CodexFactCheckModel().check(candidate),
  ]);
  const factConfidence = facts.unprovenClaims.length
    ? 0
    : Math.min(...facts.assessments.map((a) => (a.supported ? a.confidence : 0)));
  const editorial = scoreEditorial({
    meaningfulness: critique.meaningfulness,
    humanVoice: voice.score,
    originality: originality.score,
    brandAlignment: critique.brandAlignment,
    factualConfidence: factConfidence,
    clarity: critique.clarity,
    platformFit: critique.platformFit,
  });
  const passed =
    voice.passed &&
    originality.score >= 75 &&
    factConfidence >= 95 &&
    editorial >= 85 &&
    critique.containsActualIdea &&
    critique.soundsLike1122 &&
    critique.technicallyRespectable;
  const previous = results.findIndex((r: any) => r.id === p.id);
  if (previous >= 0) results.splice(previous, 1);
  results.push({
    id: p.id,
    contentSha256: createHash('sha256').update(text).digest('hex'),
    passed,
    voice,
    originality,
    factConfidence,
    editorial,
    critique,
    facts,
    reviewedAt: new Date().toISOString(),
  });
  await writeFile(
    process.env.REVIEW_FILE ??
      'marketing-intelligence/assets/campaigns/education-ai-2026-09-08/editorial-review.json',
    JSON.stringify(results, null, 2) + '\n',
  );
  console.log(
    JSON.stringify({
      id: p.id,
      passed,
      voice: voice.score,
      originality: originality.score,
      factConfidence,
      editorial,
      feedback: critique.feedbackReasons,
    }),
  );
}
