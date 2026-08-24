import type { Platform } from '@1122/shared';
import { checkHumanVoice } from './voice-checker.js';
import type {
  ContentGenerationInput,
  ContentModel,
  ContentModelResult,
  ContentSource,
  GeneratedContent,
} from './content-types.js';

export interface ContentDraftRecord {
  id: string;
  coreIdea: string;
  pillar: string;
  objective: string;
  sourceType: string;
  targetPlatforms: Platform[];
  sourceReference?: string;
  coverMode?: 'NONE' | 'GENERATED';
  sources: ContentSource[];
  recentCaptions: string[];
  regenerationFeedback?: string[];
  suggestedScheduledAt?: Date;
}

export interface StoredGeneration {
  contentId: string;
  variantCount: number;
  claimCount: number;
}

export interface ContentGenerationRepository {
  loadDrafts(limit: number, contentId?: string): Promise<ContentDraftRecord[]>;
  storeGeneration(
    draft: ContentDraftRecord,
    generated: GeneratedContent,
    modelResult: Omit<ContentModelResult, 'content'>,
  ): Promise<StoredGeneration>;
  markFailed(contentId: string, error: string): Promise<void>;
}

export interface ContentGenerationRunResult {
  considered: number;
  generated: number;
  failed: number;
  variantCount: number;
  claimCount: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    cachedInputTokens: number;
  };
  logs?: string[];
}

export class ContentGenerationService {
  constructor(
    private readonly model: ContentModel,
    private readonly repository: ContentGenerationRepository,
    private readonly context: string,
  ) {}

  async run(limit = 3, contentId?: string): Promise<ContentGenerationRunResult> {
    const drafts = await this.repository.loadDrafts(limit, contentId);
    const result: ContentGenerationRunResult = {
      considered: drafts.length,
      generated: 0,
      failed: 0,
      variantCount: 0,
      claimCount: 0,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cachedInputTokens: 0 },
    };
    const logs: string[] = [];
    for (const draft of drafts) {
      try {
        const modelResult = await this.model.generate(toGenerationInput(draft, this.context));
        validateGeneration(draft, modelResult.content);
        const stored = await this.repository.storeGeneration(draft, modelResult.content, {
          usage: modelResult.usage,
          model: modelResult.model,
          responseId: modelResult.responseId,
          ...(modelResult.trace ? { trace: modelResult.trace } : {}),
        });
        if (modelResult.trace) logs.push(modelResult.trace.logReference);
        result.generated += 1;
        result.variantCount += stored.variantCount;
        result.claimCount += stored.claimCount;
        result.usage.inputTokens += modelResult.usage.inputTokens;
        result.usage.outputTokens += modelResult.usage.outputTokens;
        result.usage.totalTokens += modelResult.usage.totalTokens;
        result.usage.cachedInputTokens += modelResult.usage.cachedInputTokens;
      } catch (error) {
        result.failed += 1;
        const message = error instanceof Error ? error.message : String(error);
        await this.repository.markFailed(draft.id, message);
      }
    }
    return logs.length ? { ...result, logs } : result;
  }
}

export function validateGeneration(draft: ContentDraftRecord, generated: GeneratedContent): void {
  const expected = new Set(draft.targetPlatforms);
  const actual = new Set(generated.variants.map((variant) => variant.platform));
  if (actual.size !== generated.variants.length) throw new Error('Duplicate platform variant');
  if (expected.size !== actual.size || [...expected].some((platform) => !actual.has(platform))) {
    throw new Error('Generated platform variants do not match the requested platforms');
  }
  const sourceIds = new Set(draft.sources.map((source) => source.id));
  for (const claim of generated.claims) {
    if (claim.sourceIds.some((sourceId) => !sourceIds.has(sourceId))) {
      throw new Error(`Claim references an unknown source: ${claim.claim}`);
    }
  }
  for (const variant of generated.variants) {
    if (draft.coverMode === 'GENERATED' && variant.format !== 'IMAGE') {
      throw new Error(
        `Generated cover request produced a non-image variant for ${variant.platform}`,
      );
    }
    if (draft.coverMode === 'NONE' && variant.format !== 'TEXT') {
      throw new Error(`No-cover request produced a media variant for ${variant.platform}`);
    }
    if (draft.sourceType === 'VIDEO' && variant.format !== 'SHORT_VIDEO') {
      throw new Error(`Video source produced a non-short variant for ${variant.platform}`);
    }
    if (draft.sourceType === 'IMAGE' && variant.format !== 'IMAGE') {
      throw new Error(`Image source produced a non-image variant for ${variant.platform}`);
    }
    const voice = checkHumanVoice([variant.title, variant.caption, variant.description].join('\n'));
    if (!voice.passed) throw new Error(`Human voice check failed: ${voice.flags.join(', ')}`);
  }
}

function toGenerationInput(draft: ContentDraftRecord, context: string): ContentGenerationInput {
  return {
    contentId: draft.id,
    coreIdea: draft.coreIdea,
    pillar: draft.pillar,
    objective: draft.objective,
    sourceType: draft.sourceType,
    ...(draft.sourceReference ? { sourceReference: draft.sourceReference } : {}),
    ...(draft.coverMode ? { coverMode: draft.coverMode } : {}),
    requestedPlatforms: draft.targetPlatforms,
    context,
    sources: draft.sources,
    recentCaptions: draft.recentCaptions,
    ...(draft.regenerationFeedback?.length
      ? { regenerationFeedback: draft.regenerationFeedback }
      : {}),
  };
}
