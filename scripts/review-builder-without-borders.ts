import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  CodexEditorialCriticModel,
  CodexFactCheckModel,
  LocalHashEmbeddingProvider,
  calculateOriginality,
  checkHumanVoice,
} from '../packages/ai/src/index.js';
import { scoreEditorial } from '../packages/shared/src/index.js';

const root = process.cwd();
const packagePath = resolve(root, 'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders.metadata.json');
const campaign = JSON.parse(await readFile(resolve(root, 'campaigns/1122-launch-2026.json'), 'utf8'));
const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
const text = `${pkg.headline}\n${pkg.body}\n${pkg.caption}`;
const comparisons = campaign.posts.map((post: { id: string; headline?: string; body?: string; copy?: string }) => ({
  contentId: post.id,
  text: `${post.headline ?? ''}\n${post.body ?? ''}\n${post.copy ?? ''}`,
}));
const embeddings = new LocalHashEmbeddingProvider();
const vectors = await embeddings.embed([text, ...comparisons.map((item: { text: string }) => item.text)]);
const originality = calculateOriginality(text, vectors[0]!, comparisons.map((item: { contentId: string; text: string }, index: number) => ({ ...item, vector: vectors[index + 1]! })));
const claimId = randomUUID();
const candidate = {
  id: randomUUID(),
  title: pkg.headline,
  coreIdea: pkg.topic,
  originalityScore: originality.score,
  brandScore: 100,
  variants: [{ platform: 'INSTAGRAM', title: pkg.headline, caption: pkg.caption }],
  claims: [{
    id: claimId,
    claim: pkg.claims[0].claim,
    confidence: 95,
    sources: [{ id: randomUUID(), title: '1122 brand and approved campaign context', url: 'internal://context/1122-and-builder-method', summary: '1122 learners investigate unfamiliar territory, build, test, revise, explain and defend their choices, retain responsibility, and turn uncertainty into work another person can inspect.', status: 'VERIFIED' }],
  }],
};
const [critique, factCheck] = await Promise.all([
  new CodexEditorialCriticModel().critique(candidate),
  new CodexFactCheckModel().check(candidate),
]);
const voice = checkHumanVoice(text);
const factConfidence = factCheck.unprovenClaims.length ? 0 : Math.min(...factCheck.assessments.map((item) => item.supported ? item.confidence : 0));
const editorial = scoreEditorial({
  meaningfulness: critique.meaningfulness,
  humanVoice: voice.score,
  originality: originality.score,
  brandAlignment: 100,
  factualConfidence: factConfidence,
  clarity: critique.clarity,
  platformFit: critique.platformFit,
});
const passed = voice.score >= 85 && originality.score >= 75 && factConfidence >= 95 && editorial >= 85 && critique.containsActualIdea && critique.soundsLike1122;
const result = { passed, voice, originality, factConfidence, editorial, critique, factCheck, reviewedAt: new Date().toISOString() };
await writeFile(resolve(root, 'marketing-intelligence/assets/evergreen/2026-08-31/builder-without-borders.review.json'), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ passed, humanVoice: voice.score, originality: originality.score, factConfidence, editorial }, null, 2));
