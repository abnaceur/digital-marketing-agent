export interface EmbeddingProvider {
  readonly model: string;
  embed(texts: string[]): Promise<number[][]>;
}

export interface MemoryComparison {
  contentId: string;
  text: string;
  vector?: number[];
}

export interface OriginalityCandidate {
  contentId: string;
  text: string;
  comparisons: MemoryComparison[];
}

export interface OriginalityRepository {
  loadCandidates(
    limit: number,
    embeddingModel: string,
    contentId?: string,
  ): Promise<OriginalityCandidate[]>;
  storeResult(input: {
    contentId: string;
    text: string;
    vector: number[];
    embeddingModel: string;
    score: number;
    closestContentId?: string;
    rejected: boolean;
  }): Promise<void>;
}

export interface OriginalityResult {
  contentId: string;
  score: number;
  closestContentId?: string;
  rejected: boolean;
}

export class OriginalityService {
  constructor(
    private readonly embeddings: EmbeddingProvider,
    private readonly repository: OriginalityRepository,
    private readonly threshold = 75,
  ) {}

  async run(limit = 10, contentId?: string): Promise<OriginalityResult[]> {
    const candidates = await this.repository.loadCandidates(
      limit,
      this.embeddings.model,
      contentId,
    );
    const results: OriginalityResult[] = [];
    for (const candidate of candidates) {
      const missing = candidate.comparisons.filter((item) => !item.vector);
      const texts = [candidate.text, ...missing.map((item) => item.text)];
      const vectors = await this.embeddings.embed(texts);
      const candidateVector = vectors[0];
      if (!candidateVector)
        throw new Error(`Embedding provider returned no vector for ${candidate.contentId}`);
      let missingIndex = 1;
      const comparisons = candidate.comparisons.map((comparison) => {
        if (comparison.vector) return { ...comparison, vector: comparison.vector };
        const vector = vectors[missingIndex++];
        if (!vector)
          throw new Error(`Embedding provider omitted comparison ${comparison.contentId}`);
        return { ...comparison, vector };
      });
      const assessment = calculateOriginality(candidate.text, candidateVector, comparisons);
      const rejected = assessment.score < this.threshold;
      await this.repository.storeResult({
        contentId: candidate.contentId,
        text: candidate.text,
        vector: candidateVector,
        embeddingModel: this.embeddings.model,
        score: assessment.score,
        ...(assessment.closestContentId ? { closestContentId: assessment.closestContentId } : {}),
        rejected,
      });
      results.push({ contentId: candidate.contentId, ...assessment, rejected });
    }
    return results;
  }
}

export function calculateOriginality(
  text: string,
  vector: number[],
  comparisons: Array<Required<MemoryComparison>>,
): { score: number; closestContentId?: string } {
  let maxSimilarity = 0;
  let closestContentId: string | undefined;
  for (const comparison of comparisons) {
    const keywordSimilarity = jaccard(tokenize(text), tokenize(comparison.text));
    const semanticSimilarity = Math.max(0, cosineSimilarity(vector, comparison.vector));
    const similarity = keywordSimilarity * 0.4 + semanticSimilarity * 0.6;
    if (similarity > maxSimilarity) {
      maxSimilarity = similarity;
      closestContentId = comparison.contentId;
    }
  }
  const score = Math.max(0, Math.min(100, Math.round((1 - maxSimilarity) * 100)));
  return { score, ...(closestContentId ? { closestContentId } : {}) };
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLocaleLowerCase('en')
      .normalize('NFKC')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 2),
  );
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 && right.size === 0) return 1;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || left.length !== right.length) return 0;
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index] ?? 0;
    const rightValue = right[index] ?? 0;
    dot += leftValue * rightValue;
    leftMagnitude += leftValue * leftValue;
    rightMagnitude += rightValue * rightValue;
  }
  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
}
