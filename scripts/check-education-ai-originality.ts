import { readFile } from 'node:fs/promises';
import { LocalHashEmbeddingProvider, calculateOriginality } from '../packages/ai/src/index.js';
const c = JSON.parse(await readFile('campaigns/education-ai-2026-09-08.json', 'utf8'));
const recent = JSON.parse(await readFile('/tmp/edai-recent.json', 'utf8'));
const memory = recent.map((p: any) => ({
  contentId: p.id,
  text: [p.title, ...p.variants.map((v: any) => v.caption)].filter(Boolean).join('\n'),
}));
const all = [
  ...memory,
  ...c.posts.map((p: any) => ({ contentId: p.id, text: p.headline + '\n' + p.caption })),
];
const v = await new LocalHashEmbeddingProvider().embed(all.map((p) => p.text));
for (let i = 0; i < c.posts.length; i++) {
  const j = memory.length + i;
  console.log(
    JSON.stringify({
      id: c.posts[i].id,
      ...calculateOriginality(
        all[j].text,
        v[j]!,
        all.flatMap((p, k) => (j === k ? [] : [{ ...p, vector: v[k]! }])),
      ),
    }),
  );
}
