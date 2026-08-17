import type { EmbeddingProvider } from './originality.js';

/** Deterministic local feature hashing keeps originality memory independent of an API key. */
export class LocalHashEmbeddingProvider implements EmbeddingProvider {
  readonly model: string;

  constructor(private readonly dimensions = 768) {
    if (!Number.isInteger(dimensions) || dimensions < 64) {
      throw new Error('Local embedding dimensions must be an integer of at least 64');
    }
    this.model = `local-feature-hash-v1-${dimensions}`;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => embedText(text, this.dimensions));
  }
}

function embedText(text: string, dimensions: number): number[] {
  const vector = Array<number>(dimensions).fill(0);
  const tokens = text
    .toLocaleLowerCase('en')
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const features = [
    ...tokens.map((token) => [`word:${token}`, 1] as const),
    ...tokens.slice(1).map((token, index) => [`pair:${tokens[index]}:${token}`, 1.4] as const),
  ];
  for (const [feature, weight] of features) {
    const hash = fnv1a(feature);
    const index = hash % dimensions;
    vector[index] = (vector[index] ?? 0) + (hash & 1 ? weight : -weight);
  }
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude === 0 ? vector : vector.map((value) => value / magnitude);
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(value, 'utf8')) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
