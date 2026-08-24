import { z } from 'zod';
import type { AiEngineTrace } from './codex-cli-engine.js';

export const contentPlatformSchema = z.enum([
  'INSTAGRAM',
  'FACEBOOK',
  'LINKEDIN',
  'YOUTUBE',
  'X',
  'TIKTOK',
  'THREADS',
]);

export const contentFormatSchema = z.enum([
  'TEXT',
  'IMAGE',
  'CAROUSEL',
  'SHORT_VIDEO',
  'LONG_VIDEO',
]);

export const generatedContentSchema = z.object({
  title: z.string().min(3).max(160),
  coreMessage: z.string().min(20).max(1_200),
  visualBrief: z.string().min(10).max(1_200),
  variants: z
    .array(
      z.object({
        platform: contentPlatformSchema,
        format: contentFormatSchema,
        title: z.string().max(160),
        caption: z.string().min(20).max(4_000),
        description: z.string().max(5_000),
        hashtags: z.array(z.string().regex(/^#[\p{L}\p{N}_]+$/u)).max(8),
        callToAction: z.string().max(240),
      }),
    )
    .min(1)
    .max(7),
  claims: z
    .array(
      z.object({
        claim: z.string().min(5).max(1_000),
        sourceIds: z.array(z.string().uuid()).min(1),
        confidence: z.number().int().min(0).max(100),
      }),
    )
    .max(20),
});

export type GeneratedContent = z.infer<typeof generatedContentSchema>;
export type GeneratedVariant = GeneratedContent['variants'][number];
export type CoverModePreference = 'NONE' | 'GENERATED';

export interface ContentSource {
  id: string;
  title: string;
  url: string;
  summary: string;
}

export interface ContentGenerationInput {
  contentId: string;
  coreIdea: string;
  pillar: string;
  objective: string;
  sourceType: string;
  sourceReference?: string;
  coverMode?: CoverModePreference;
  requestedPlatforms: Array<z.infer<typeof contentPlatformSchema>>;
  context: string;
  sources: ContentSource[];
  recentCaptions: string[];
  regenerationFeedback?: string[];
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens: number;
}

export interface ContentModelResult {
  content: GeneratedContent;
  usage: ModelUsage;
  model: string;
  responseId: string;
  trace?: AiEngineTrace;
}

export interface ContentModel {
  generate(input: ContentGenerationInput): Promise<ContentModelResult>;
}
