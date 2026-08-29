import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { calculateOriginality } from '../packages/ai/src/originality.js';
import { checkHumanVoice } from '../packages/ai/src/voice-checker.js';
import { LocalHashEmbeddingProvider } from '../packages/ai/src/local-embeddings.js';

type Post = { id: string; date: string; platform: string; copy: string };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const campaign = JSON.parse(
  await readFile(resolve(root, 'campaigns/1122-launch-2026.json'), 'utf8'),
) as { posts: Post[] };
const grouped = new Map<string, Post[]>();
for (const post of campaign.posts) grouped.set(post.date, [...(grouped.get(post.date) ?? []), post]);

const embeddings = new LocalHashEmbeddingProvider();
const daily = [...grouped].map(([date, posts]) => ({
  date,
  text: posts.map((post) => post.copy).join('\n\n'),
  posts,
}));
const vectors = await embeddings.embed(daily.map((item) => item.text));
let failed = false;
for (const [index, item] of daily.entries()) {
  const voice = item.posts.map((post) => ({ id: post.id, ...checkHumanVoice(post.copy) }));
  const originality = calculateOriginality(
    item.text,
    vectors[index]!,
    daily
      .map((other, otherIndex) => ({
        contentId: other.date,
        text: other.text,
        vector: vectors[otherIndex]!,
      }))
      .filter((other) => other.contentId !== item.date),
  );
  const voiceScore = Math.min(...voice.map((result) => result.score));
  const voiceFlags = voice.flatMap((result) => result.flags.map((flag) => `${result.id}:${flag}`));
  const passed = voiceScore >= 85 && voiceFlags.length === 0 && originality.score >= 75;
  if (!passed) failed = true;
  console.info(
    JSON.stringify({
      date: item.date,
      humanVoice: voiceScore,
      voiceFlags,
      originality: originality.score,
      closestDate: originality.closestContentId ?? null,
      passed,
    }),
  );
}
if (failed) process.exitCode = 1;
