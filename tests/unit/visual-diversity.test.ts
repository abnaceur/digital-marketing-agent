import { describe, expect, it } from 'vitest';
import { scoreVisualDiversity, type VisualFingerprint } from '../../packages/media/src/index.js';

function item(id: string, overrides: Partial<VisualFingerprint> = {}): VisualFingerprint {
  return {
    id,
    medium: 'Software',
    environment: `environment-${id}`,
    cameraAngle: `camera-${id}`,
    subject: `subject-${id}`,
    dominantConcept: `concept-${id}`,
    hasPeople: true,
    indoor: true,
    ...overrides,
  };
}

describe('campaign visual diversity', () => {
  it('collapses platform recompositions of one content idea before scoring distribution', () => {
    const result = scoreVisualDiversity([
      item('ig', { sequenceKey: '2026-08-28' }),
      item('x', { sequenceKey: '2026-08-28' }),
      item('li', { sequenceKey: '2026-08-28' }),
      item('next', { sequenceKey: '2026-08-29', medium: 'Research' }),
    ]);
    expect(result.distribution).toEqual({ Software: 1, Research: 1 });
    expect(result.warnings).toEqual([]);
  });

  it('flags repeated scene fingerprints among neighboring content ideas', () => {
    const shared = {
      medium: 'Physical Building',
      environment: 'industrial workshop',
      cameraAngle: 'wide',
      subject: 'person using machinery',
      dominantConcept: 'fabrication',
    };
    const result = scoreVisualDiversity([
      item('one', { sequenceKey: 'one', ...shared }),
      item('two', { sequenceKey: 'two', ...shared }),
    ]);
    expect(result.warnings[0]?.matchingSignals).toHaveLength(5);
    expect(result.score).toBeLessThan(90);
  });
});
