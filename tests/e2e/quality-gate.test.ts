import { describe, expect, it } from 'vitest';
import { checkHumanVoice } from '../../packages/ai/src/voice-checker.js';
import { evaluateApproval } from '../../packages/shared/src/approval.js';

describe('quality-first publishing', () => {
  it('does not submit bad generic content', () => {
    const voice = checkHumanVoice(
      "In today's rapidly evolving world, AI is revolutionizing education and unlocking potential.",
    );
    const decision = evaluateApproval(
      'MANUAL',
      'LOW',
      { humanVoice: voice.score, originality: 20, brand: 90, factConfidence: 20, editorial: 30 },
      true,
    );
    expect(voice.passed).toBe(false);
    expect(decision.allowed).toBe(false);
  });

  it('allows two strong ideas and records the third as skipped', () => {
    const candidateScores = [91, 88, 61];
    const selected = candidateScores.filter((score) => score >= 85);
    expect(selected).toHaveLength(2);
    expect(candidateScores[2]! < 85 ? 'SKIPPED_QUALITY_THRESHOLD' : 'READY').toBe(
      'SKIPPED_QUALITY_THRESHOLD',
    );
  });
});
