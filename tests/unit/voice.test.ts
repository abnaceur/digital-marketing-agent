import { describe, expect, it } from 'vitest';
import { checkHumanVoice } from '../../packages/ai/src/voice-checker.js';

describe('human voice', () => {
  it('rejects generic AI wording', () => {
    const result = checkHumanVoice(
      "In today's rapidly evolving world, AI is a revolutionary game changer for education. 🚀🔥",
    );
    expect(result.passed).toBe(false);
    expect(result.flags).toContain('RAPIDLY_EVOLVING');
    expect(result.score).toBeLessThan(85);
  });

  it('accepts a specific human observation', () => {
    const result = checkHumanVoice(
      'A coding agent can produce an answer in seconds. The harder skill is deciding whether the answer deserves to exist.',
    );
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });
});
