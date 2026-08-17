import { describe, expect, it, vi } from 'vitest';
import {
  calculateOriginality,
  LocalHashEmbeddingProvider,
  OriginalityService,
  type EmbeddingProvider,
  type OriginalityRepository,
} from '../../packages/ai/src/index.js';

describe('originality engine', () => {
  it('scores semantically and lexically duplicated content below the threshold', () => {
    const result = calculateOriginality(
      'Builders explain decisions, tests, failures, and debugging.',
      [1, 0],
      [
        {
          contentId: 'old-1',
          text: 'Builders explain their decisions, tests, failures, and debugging.',
          vector: [0.99, 0.01],
        },
      ],
    );
    expect(result.score).toBeLessThan(25);
    expect(result.closestContentId).toBe('old-1');
  });

  it('stores a quality rejection when originality is below 75', async () => {
    const stored = vi.fn(async () => undefined);
    const repository: OriginalityRepository = {
      loadCandidates: async () => [
        {
          contentId: 'new-1',
          text: 'The same builder insight appears again.',
          comparisons: [
            { contentId: 'old-1', text: 'The same builder insight appears again.', vector: [1, 0] },
          ],
        },
      ],
      storeResult: stored,
    };
    const embeddings: EmbeddingProvider = {
      model: 'test-embedding',
      embed: async () => [[1, 0]],
    };
    const results = await new OriginalityService(embeddings, repository).run();
    expect(results[0]).toMatchObject({ score: 0, rejected: true, closestContentId: 'old-1' });
    expect(stored).toHaveBeenCalledWith(expect.objectContaining({ rejected: true, score: 0 }));
  });

  it('creates deterministic local vectors without an API dependency', async () => {
    const provider = new LocalHashEmbeddingProvider(64);
    const first = await provider.embed(['builder decisions and tests', 'different topic']);
    const second = await provider.embed(['builder decisions and tests']);
    expect(provider.model).toBe('local-feature-hash-v1-64');
    expect(first).toHaveLength(2);
    expect(first[0]).toHaveLength(64);
    expect(first[0]).toEqual(second[0]);
    expect(first[0]).not.toEqual(first[1]);
  });
});
