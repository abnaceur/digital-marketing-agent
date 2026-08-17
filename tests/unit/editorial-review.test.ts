import { describe, expect, it, vi } from 'vitest';
import {
  CodexEditorialCriticModel,
  CodexFactCheckModel,
  EditorialReviewService,
  type CodexStructuredEngine,
  type EditorialCandidate,
  type EditorialCriticModel,
  type EditorialRepository,
  type FactCheckModel,
} from '../../packages/ai/src/index.js';

const claimId = '11111111-1111-4111-8111-111111111111';

function candidate(overrides: Partial<EditorialCandidate> = {}): EditorialCandidate {
  return {
    id: 'content-1',
    title: 'What a project should prove',
    coreIdea: 'A builder should be able to explain decisions, tests, and failures.',
    originalityScore: 90,
    brandScore: 100,
    variants: [
      {
        platform: 'LINKEDIN',
        title: 'What a project should prove',
        caption:
          'Generated code can hide weak judgment. Ask for the decisions, tests, and failures that shaped the result.',
      },
    ],
    claims: [
      {
        id: claimId,
        claim: 'The referenced study changed its project evaluation approach.',
        confidence: 96,
        sources: [
          {
            id: 'source-1',
            title: 'Primary research',
            url: 'https://example.edu/study',
            summary: 'The institution reports a changed evaluation approach.',
            status: 'VERIFIED',
          },
        ],
      },
    ],
    ...overrides,
  };
}

const passingCritic: EditorialCriticModel = {
  critique: async () => ({
    meaningfulness: 95,
    brandAlignment: 98,
    clarity: 94,
    platformFit: 92,
    containsActualIdea: true,
    soundsLike1122: true,
    firstSentenceInteresting: true,
    technicallyRespectable: true,
    feedbackReasons: [],
  }),
};

const passingFactChecker: FactCheckModel = {
  check: async () => ({
    assessments: [
      { claimId, supported: true, confidence: 98, rationale: 'The verified source supports it.' },
    ],
    unprovenClaims: [],
  }),
};

describe('editorial review', () => {
  it('normalizes a critic response that consistently uses a 1-to-10 scale', async () => {
    const engine: CodexStructuredEngine = {
      runStructured: async () => ({
        output: {
          meaningfulness: 9,
          brandAlignment: 8,
          clarity: 9,
          platformFit: 9,
          containsActualIdea: true,
          soundsLike1122: true,
          firstSentenceInteresting: true,
          technicallyRespectable: true,
          feedbackReasons: [],
        },
        trace: {
          provider: 'codex-cli',
          threadId: 'thread-1',
          model: 'test',
          logReference: 'test.jsonl',
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedInputTokens: 0 },
        },
      }),
    };

    await expect(new CodexEditorialCriticModel({ engine }).critique(candidate())).resolves.toEqual(
      expect.objectContaining({
        meaningfulness: 90,
        brandAlignment: 80,
        clarity: 90,
        platformFit: 90,
      }),
    );
  });

  it('tells the fact checker not to treat first-party principles as external claims', async () => {
    let prompt = '';
    const engine: CodexStructuredEngine = {
      runStructured: async (request) => {
        prompt = request.prompt;
        return {
          output: { assessments: [], unprovenClaims: [] },
          trace: {
            provider: 'codex-cli',
            threadId: 'thread-1',
            model: 'test',
            logReference: 'test.jsonl',
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedInputTokens: 0 },
          },
        };
      },
    };

    await new CodexFactCheckModel({ engine }).check(candidate({ claims: [] }));
    expect(prompt).toContain('first-party descriptions of 1122 philosophy and practice');
    expect(prompt).toContain('externally testable fact');
  });

  it('passes specific, sourced, human content and computes the weighted score', async () => {
    const storeReview = vi.fn(async () => undefined);
    const repository: EditorialRepository = {
      loadCandidates: async () => [candidate()],
      storeReview,
    };
    await expect(
      new EditorialReviewService(passingFactChecker, passingCritic, repository).run(),
    ).resolves.toEqual({ considered: 1, passed: 1, rejected: 0 });
    expect(storeReview).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: 'PASS',
        humanVoiceScore: 100,
        factConfidence: 98,
        editorialScore: expect.any(Number),
        riskLevel: 'LOW',
      }),
    );
  });

  it('rejects an externally verifiable statement that has no registered provenance', async () => {
    const storeReview = vi.fn(async () => undefined);
    const factChecker: FactCheckModel = {
      check: async () => ({
        assessments: [
          { claimId, supported: true, confidence: 98, rationale: 'Registered claim supported.' },
        ],
        unprovenClaims: ['Learner completion increased by 42%.'],
      }),
    };
    const repository: EditorialRepository = {
      loadCandidates: async () => [candidate()],
      storeReview,
    };
    await new EditorialReviewService(factChecker, passingCritic, repository).run();
    expect(storeReview).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: 'REJECT',
        factConfidence: 0,
        feedbackReasons: ['FACTUAL_PROBLEM'],
      }),
    );
  });

  it('rejects generic AI language regardless of strong model scores', async () => {
    const storeReview = vi.fn(async () => undefined);
    const generic = candidate({
      claims: [],
      variants: [
        {
          platform: 'LINKEDIN',
          caption:
            "In today's rapidly evolving world, AI is a game changer for education and can unlock your potential.",
        },
      ],
    });
    const factChecker: FactCheckModel = {
      check: async () => ({ assessments: [], unprovenClaims: [] }),
    };
    const repository: EditorialRepository = { loadCandidates: async () => [generic], storeReview };
    await new EditorialReviewService(factChecker, passingCritic, repository).run();
    expect(storeReview).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: 'REJECT',
        feedbackReasons: expect.arrayContaining(['RAPIDLY_EVOLVING']),
      }),
    );
  });
});
