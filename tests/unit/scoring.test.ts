import { describe, expect, it } from 'vitest';
import { scoreClip, scoreEditorial, scoreTrend } from '../../packages/shared/src/scoring.js';

describe('quality scoring', () => {
  it('applies trend weights and saturation penalty', () => {
    expect(
      scoreTrend({
        relevanceTo1122: 100,
        originalityOpportunity: 80,
        educationalValue: 80,
        freshness: 80,
        audienceInterest: 80,
        saturation: 50,
      }),
    ).toBe(76);
  });

  it('scores clips with the specified weights', () => {
    expect(
      scoreClip({
        hookStrength: 100,
        contextIndependence: 100,
        clarity: 80,
        educationalValue: 80,
        relevanceTo1122: 80,
        originality: 80,
        audiovisualQuality: 80,
      }),
    ).toBe(88);
  });

  it('requires substance across editorial dimensions', () => {
    expect(
      scoreEditorial({
        meaningfulness: 90,
        humanVoice: 90,
        originality: 80,
        brandAlignment: 90,
        factualConfidence: 100,
        clarity: 90,
        platformFit: 80,
      }),
    ).toBe(90);
  });

  it('rejects out-of-range inputs', () => {
    expect(() =>
      scoreTrend({
        relevanceTo1122: 101,
        originalityOpportunity: 0,
        educationalValue: 0,
        freshness: 0,
        audienceInterest: 0,
        saturation: 0,
      }),
    ).toThrow(/between 0 and 100/);
  });
});
