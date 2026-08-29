import {
  CodexEditorialCriticModel,
  CodexFactCheckModel,
  EditorialReviewService,
  LocalHashEmbeddingProvider,
  OriginalityService,
  PrismaEditorialRepository,
  PrismaOriginalityRepository,
} from '../packages/ai/src/index.js';
import { prisma } from '../packages/database/src/index.js';

const contents = await prisma.content.findMany({
  where: process.env.CONTENT_REFERENCE
    ? { sourceReference: process.env.CONTENT_REFERENCE }
    : { sourceReference: { startsWith: '1122-launch-2026:' } },
  select: { id: true, sourceReference: true },
  orderBy: { sourceReference: 'asc' },
});
const expected = process.env.CONTENT_REFERENCE ? 1 : 20;
if (contents.length !== expected)
  throw new Error(`Expected ${expected} launch content ideas, found ${contents.length}`);

const originality = new OriginalityService(
  new LocalHashEmbeddingProvider(),
  new PrismaOriginalityRepository(),
);
const originalityResults = process.env.CONTENT_REFERENCE
  ? await originality.run(1, contents[0]!.id)
  : await originality.run(20);
console.info(`Originality complete: ${JSON.stringify(originalityResults)}`);

if (process.env.ORIGINALITY_ONLY === 'true') {
  await prisma.$disconnect();
  process.exit(0);
}

const editorial = new EditorialReviewService(
  new CodexFactCheckModel(),
  new CodexEditorialCriticModel(),
  new PrismaEditorialRepository(),
);
for (const [index, content] of contents.entries()) {
  const result = await editorial.run(1, content.id);
  console.info(
    `Editorial ${index + 1}/${contents.length} ${content.sourceReference}: ${JSON.stringify(result)}`,
  );
}

const summary = await prisma.content.groupBy({
  by: ['status'],
  where: { sourceReference: { startsWith: '1122-launch-2026:' } },
  _count: true,
});
console.info(`Review summary: ${JSON.stringify(summary)}`);
await prisma.$disconnect();
