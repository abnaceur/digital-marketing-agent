import { describe, expect, it } from 'vitest';
import { mediaRelevance } from '../../packages/strategy/src/repository.js';

describe('internal media matching', () => {
  it('ranks a founder discussion about the discovered topic above unrelated footage', () => {
    const topic = 'AI coding agents are changing software development education';
    const relevant = mediaRelevance(
      topic,
      'Founder discussion about AI-assisted coding, software projects, and builder education',
    );
    const unrelated = mediaRelevance(topic, 'Community members visit a robotics exhibition');
    expect(relevant).toBeGreaterThan(unrelated);
    expect(relevant).toBeGreaterThanOrEqual(0.1);
  });
});
