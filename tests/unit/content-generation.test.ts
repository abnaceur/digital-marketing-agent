import { describe, expect, it, vi } from 'vitest';
import {
  CodexContentModel,
  ContentGenerationService,
  validateGeneration,
  type ContentDraftRecord,
  type ContentGenerationRepository,
  type ContentModel,
  type CodexStructuredEngine,
  type GeneratedContent,
} from '../../packages/ai/src/index.js';

const sourceId = '11111111-1111-4111-8111-111111111111';

function draft(overrides: Partial<ContentDraftRecord> = {}): ContentDraftRecord {
  return {
    id: 'content-1',
    coreIdea: 'AI changes what a software education project should evaluate.',
    pillar: 'AI_EDUCATION',
    objective: 'EDUCATE',
    sourceType: 'RESEARCH',
    targetPlatforms: ['INSTAGRAM', 'LINKEDIN', 'X'],
    sourceReference: 'trend:one',
    sources: [
      {
        id: sourceId,
        title: 'Primary source',
        url: 'https://example.edu/research',
        summary: 'The study describes a change in project evaluation.',
      },
    ],
    recentCaptions: [],
    ...overrides,
  };
}

function generated(overrides: Partial<GeneratedContent> = {}): GeneratedContent {
  return {
    title: 'What should a software project prove now?',
    coreMessage:
      'A useful project shows judgment, debugging, and the ability to explain decisions.',
    visualBrief: 'A real project review with code, notes, and one clear question on screen.',
    variants: [
      {
        platform: 'INSTAGRAM',
        format: 'IMAGE',
        title: 'What should the project prove?',
        caption:
          'Code generation is easier. Explaining a decision, testing it, and finding the failure still reveal how someone builds.',
        description: '',
        hashtags: ['#AIEducation'],
        callToAction: 'What would you evaluate?',
      },
      {
        platform: 'LINKEDIN',
        format: 'TEXT',
        title: 'Project evaluation after code generation',
        caption:
          'When generating code becomes easier, assessment has to examine judgment: why this approach, what failed, and how the learner verified the result.',
        description: '',
        hashtags: [],
        callToAction: 'Share the evidence you would ask a learner to show.',
      },
      {
        platform: 'X',
        format: 'TEXT',
        title: '',
        caption:
          'If code is cheap to generate, the valuable evidence is the builder’s judgment: choices, tests, failures, and explanations.',
        description: '',
        hashtags: [],
        callToAction: 'What would you assess?',
      },
    ],
    claims: [
      {
        claim: 'The source describes a change in project evaluation.',
        sourceIds: [sourceId],
        confidence: 96,
      },
    ],
    ...overrides,
  };
}

describe('content generation', () => {
  it('preserves authentic image formats instead of replacing source media', () => {
    const imageDraft = draft({ sourceType: 'IMAGE', sourceReference: `image:${sourceId}` });
    const imageGeneration = generated({
      variants: generated().variants.map((variant) => ({ ...variant, format: 'IMAGE' as const })),
    });
    expect(() => validateGeneration(imageDraft, imageGeneration)).not.toThrow();
    expect(() =>
      validateGeneration(imageDraft, {
        ...imageGeneration,
        variants: imageGeneration.variants.map((variant, index) =>
          index === 0 ? { ...variant, format: 'TEXT' } : variant,
        ),
      }),
    ).toThrow(/non-image/);
  });

  it('enforces the user cover choice across every platform variant', () => {
    const imageVariants = generated({
      variants: generated().variants.map((variant) => ({ ...variant, format: 'IMAGE' as const })),
    });
    const textVariants = generated({
      variants: generated().variants.map((variant) => ({ ...variant, format: 'TEXT' as const })),
    });

    expect(() =>
      validateGeneration(draft({ sourceType: 'ORIGINAL', coverMode: 'GENERATED' }), imageVariants),
    ).not.toThrow();
    expect(() =>
      validateGeneration(draft({ sourceType: 'ORIGINAL', coverMode: 'NONE' }), textVariants),
    ).not.toThrow();
    expect(() =>
      validateGeneration(draft({ sourceType: 'ORIGINAL', coverMode: 'GENERATED' }), textVariants),
    ).toThrow(/non-image/);
    expect(() =>
      validateGeneration(draft({ sourceType: 'ORIGINAL', coverMode: 'NONE' }), imageVariants),
    ).toThrow(/No-cover/);
  });

  it('generates, validates, and stores structured platform variants with usage', async () => {
    const stored = vi.fn(async () => ({ contentId: 'content-1', variantCount: 3, claimCount: 1 }));
    const repository: ContentGenerationRepository = {
      loadDrafts: async () => [draft()],
      storeGeneration: stored,
      markFailed: vi.fn(async () => undefined),
    };
    const model: ContentModel = {
      generate: async () => ({
        content: generated(),
        model: 'test-model',
        responseId: 'response-1',
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150, cachedInputTokens: 20 },
      }),
    };
    const result = await new ContentGenerationService(model, repository, '1122 context').run();
    expect(result).toMatchObject({ generated: 1, failed: 0, variantCount: 3, claimCount: 1 });
    expect(result.usage).toEqual({
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      cachedInputTokens: 20,
    });
    expect(stored).toHaveBeenCalledOnce();
  });

  it('passes editorial feedback into regenerated model input', async () => {
    const generate = vi.fn(async () => ({
      content: generated(),
      model: 'test-model',
      responseId: 'response-2',
      usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150, cachedInputTokens: 0 },
    }));
    const repository: ContentGenerationRepository = {
      loadDrafts: async () => [
        draft({ regenerationFeedback: ['TOO_GENERIC', 'WRONG_1122_VOICE: Be more specific'] }),
      ],
      storeGeneration: async () => ({ contentId: 'content-1', variantCount: 3, claimCount: 1 }),
      markFailed: vi.fn(async () => undefined),
    };

    await new ContentGenerationService({ generate }, repository, '1122 context').run();

    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        regenerationFeedback: ['TOO_GENERIC', 'WRONG_1122_VOICE: Be more specific'],
      }),
    );
  });

  it('rejects unknown claim sources and records a failed content item', async () => {
    const markFailed = vi.fn(async () => undefined);
    const repository: ContentGenerationRepository = {
      loadDrafts: async () => [draft()],
      storeGeneration: vi.fn(async () => ({
        contentId: 'content-1',
        variantCount: 0,
        claimCount: 0,
      })),
      markFailed,
    };
    const model: ContentModel = {
      generate: async () => ({
        content: generated({
          claims: [
            {
              claim: 'Unsupported external claim',
              sourceIds: ['22222222-2222-4222-8222-222222222222'],
              confidence: 99,
            },
          ],
        }),
        model: 'test-model',
        responseId: 'response-2',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedInputTokens: 0 },
      }),
    };
    const result = await new ContentGenerationService(model, repository, 'context').run();
    expect(result).toMatchObject({ generated: 0, failed: 1 });
    expect(markFailed).toHaveBeenCalledWith('content-1', expect.stringContaining('unknown source'));
  });

  it('requires exactly the requested native platforms', () => {
    expect(() =>
      validateGeneration(draft(), generated({ variants: generated().variants.slice(0, 2) })),
    ).toThrow('do not match');
  });

  it('accepts exactly the channels snapped onto the content item', () => {
    const selected = generated({
      variants: generated()
        .variants.slice(0, 2)
        .map((variant, index) => ({
          ...variant,
          platform: index === 0 ? ('FACEBOOK' as const) : ('THREADS' as const),
        })),
    });
    const configuredDraft = draft({ targetPlatforms: ['FACEBOOK', 'THREADS'] });

    expect(() => validateGeneration(configuredDraft, selected)).not.toThrow();
    expect(() =>
      validateGeneration(configuredDraft, {
        ...selected,
        variants: [...selected.variants, generated().variants[2]!],
      }),
    ).toThrow('do not match');
  });

  it('calls the Codex engine with strict structured output and preserves its trace', async () => {
    const runStructured = vi.fn(async () => ({
      output: generated(),
      trace: {
        provider: 'codex-cli' as const,
        threadId: 'thread-1',
        model: 'configured-default',
        logReference: 'ai-runs/2026-08-15/run.jsonl',
        usage: {
          inputTokens: 20,
          outputTokens: 10,
          totalTokens: 30,
          cachedInputTokens: 4,
        },
      },
    }));
    const model = new CodexContentModel({
      engine: { runStructured } as unknown as CodexStructuredEngine,
    });
    const result = await model.generate({
      contentId: draft().id,
      coreIdea: draft().coreIdea,
      pillar: draft().pillar,
      objective: draft().objective,
      sourceType: draft().sourceType,
      sourceReference: draft().sourceReference,
      coverMode: 'GENERATED',
      requestedPlatforms: ['INSTAGRAM', 'LINKEDIN', 'X'],
      context: '1122 context',
      sources: draft().sources,
      recentCaptions: [],
    });
    expect(result.usage.totalTokens).toBe(30);
    expect(result.trace?.logReference).toBe('ai-runs/2026-08-15/run.jsonl');
    expect(runStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        outputSchema: expect.objectContaining({ type: 'object', additionalProperties: false }),
        prompt: expect.stringMatching(
          /1122 context[\s\S]*Every platform variant must use the IMAGE format/,
        ),
      }),
    );
  });
});
