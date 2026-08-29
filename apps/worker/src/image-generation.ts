import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { CodexUnderlyingImageGenerator, type UnderlyingImageGenerator } from '@1122/ai';
import { prisma, type Platform } from '@1122/database';
import {
  composeBrandedImage,
  loadAndValidateBrandConfig,
  sha256File,
  type BrandTemplate,
  type ValidBrandConfig,
} from '@1122/media';

export interface ImageGenerationVariant {
  id: string;
  platform: Platform;
  templateId: string;
  headline: string;
  body?: string;
  visualDirection?: Record<string, unknown>;
}

export interface ImageGenerationContent {
  id: string;
  coreIdea: string;
  visualBrief: string;
  generationInstructions?: string[];
  variants: ImageGenerationVariant[];
}

export interface ImageGenerationRepository {
  loadPending(limit: number, contentId?: string): Promise<ImageGenerationContent[]>;
  markGenerating(contentId: string): Promise<void>;
  markComplete(input: {
    content: ImageGenerationContent;
    underlyings: Array<{
      variantId: string;
      orientation: 'square' | 'portrait' | 'landscape';
      path: string;
      sha256: string;
      model: string;
      logReference?: string;
    }>;
    outputs: Array<{
      variant: ImageGenerationVariant;
      path: string;
      sha256: string;
      width: number;
      height: number;
    }>;
  }): Promise<void>;
  recordFailure(contentId: string, error: string): Promise<void>;
}

export interface ImageGenerationDependencies {
  repository: ImageGenerationRepository;
  generator: UnderlyingImageGenerator;
  brand: ValidBrandConfig | undefined;
  generatedRoot: string;
  writeFile(path: string, data: Buffer): Promise<void>;
  compose(input: {
    underlyingImage: Buffer;
    template: BrandTemplate;
    brand: ValidBrandConfig;
    headline: string;
    body?: string;
  }): Promise<Buffer>;
  checksum(path: string): Promise<string>;
}

export async function processPendingImageGeneration(
  limit = 3,
  providedDependencies?: ImageGenerationDependencies,
  contentId?: string,
): Promise<{
  considered: number;
  completed: number;
  failed: number;
  blocked: number;
  outputs: number;
}> {
  const dependencies = providedDependencies ?? (await defaultDependencies());
  const contents = await dependencies.repository.loadPending(limit, contentId);
  const result = { considered: contents.length, completed: 0, failed: 0, blocked: 0, outputs: 0 };
  if (!dependencies.brand) return { ...result, blocked: contents.length };
  for (const content of contents) {
    try {
      await dependencies.repository.markGenerating(content.id);
      const directory = resolve(dependencies.generatedRoot, 'images', content.id);
      const generatedByVariant = new Map<
        string,
        Awaited<ReturnType<UnderlyingImageGenerator['generate']>>
      >();
      for (const variant of content.variants) {
        const orientation = orientationFor(variant.templateId);
        generatedByVariant.set(
          variant.id,
          await dependencies.generator.generate({
            visualBrief: visualDirectionPrompt(variant.visualDirection) || content.visualBrief,
            coreIdea: content.coreIdea,
            orientation,
            ...(content.generationInstructions?.length
              ? { generationInstructions: content.generationInstructions }
              : {}),
          }),
        );
      }
      const underlyings = [];
      for (const variant of content.variants) {
        const orientation = orientationFor(variant.templateId);
        const generated = generatedByVariant.get(variant.id);
        if (!generated) throw new Error(`Underlying image missing for variant ${variant.id}`);
        const path = resolve(directory, `underlying-${variant.id}.png`);
        await dependencies.writeFile(path, generated.data);
        underlyings.push({
          variantId: variant.id,
          orientation,
          path,
          sha256: await dependencies.checksum(path),
          model: generated.model,
          logReference: generated.trace.logReference,
        });
      }
      const outputs = [];
      for (const variant of content.variants) {
        const template = dependencies.brand.templates.get(variant.templateId);
        if (!template) throw new Error(`Brand template not found: ${variant.templateId}`);
        const generated = generatedByVariant.get(variant.id);
        if (!generated)
          throw new Error(`Underlying image was not generated: ${variant.templateId}`);
        const buffer = await dependencies.compose({
          underlyingImage: generated.data,
          template,
          brand: dependencies.brand,
          headline: variant.headline,
          ...(variant.body ? { body: variant.body } : {}),
        });
        const path = resolve(directory, `${variant.platform.toLowerCase()}.png`);
        await dependencies.writeFile(path, buffer);
        outputs.push({
          variant,
          path,
          sha256: await dependencies.checksum(path),
          width: template.width,
          height: template.height,
        });
      }
      await dependencies.repository.markComplete({
        content,
        underlyings,
        outputs,
      });
      result.completed += 1;
      result.outputs += outputs.length;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.repository.recordFailure(content.id, message);
    }
  }
  return result;
}

export class PrismaImageGenerationRepository implements ImageGenerationRepository {
  async loadPending(limit: number, contentId?: string): Promise<ImageGenerationContent[]> {
    const [contents, globalSetting] = await Promise.all([
      prisma.content.findMany({
        where: {
          ...(contentId ? { id: contentId } : {}),
          status: { in: ['DRAFT', 'MEDIA_GENERATING'] },
          originalityScore: { gte: 75 },
          variants: {
            some: { format: { in: ['IMAGE', 'CAROUSEL'] }, mediaAssetIds: { isEmpty: true } },
          },
        },
        include: { variants: true, revisions: { orderBy: { revision: 'desc' }, take: 1 } },
        orderBy: { createdAt: 'asc' },
        take: limit,
      }),
      prisma.setting.findUnique({
        where: { key: 'image_generation_rules' },
        select: { value: true },
      }),
    ]);
    const globalRules = stringList(globalSetting?.value);
    return contents.flatMap((content) => {
      const snapshot = jsonObject(content.revisions[0]?.snapshot);
      const generated = jsonObject(snapshot.generated);
      const visualBrief = generated.visualBrief;
      if (typeof visualBrief !== 'string' || !visualBrief.trim()) return [];
      const variants = content.variants.flatMap((variant) => {
        if (!['IMAGE', 'CAROUSEL'].includes(variant.format) || variant.mediaAssetIds.length)
          return [];
        return [
          {
            id: variant.id,
            platform: variant.platform,
            templateId: templateForPlatform(variant.platform),
            headline: variant.title ?? content.title ?? content.coreIdea,
            ...(variant.caption ? { body: variant.caption.slice(0, 280) } : {}),
            ...(Object.keys(jsonObject(variant.visualDirection)).length
              ? { visualDirection: jsonObject(variant.visualDirection) }
              : {}),
          },
        ];
      });
      if (!variants.length) return [];
      return [
        {
          id: content.id,
          coreIdea: content.coreIdea,
          visualBrief,
          generationInstructions: globalRules,
          variants,
        },
      ];
    });
  }

  async markGenerating(contentId: string): Promise<void> {
    await prisma.content.update({ where: { id: contentId }, data: { status: 'MEDIA_GENERATING' } });
  }

  async markComplete(input: {
    content: ImageGenerationContent;
    underlyings: Array<{
      variantId: string;
      orientation: 'square' | 'portrait' | 'landscape';
      path: string;
      sha256: string;
      model: string;
      logReference?: string;
    }>;
    outputs: Array<{
      variant: ImageGenerationVariant;
      path: string;
      sha256: string;
      width: number;
      height: number;
    }>;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      for (const underlying of input.underlyings) {
        await tx.mediaAsset.create({
          data: {
            kind: 'IMAGE_GENERATED_UNDERLYING',
            path: underlying.path,
            mimeType: 'image/png',
            sha256: underlying.sha256,
            metadata: {
              contentId: input.content.id,
              variantId: underlying.variantId,
              model: underlying.model,
              orientation: underlying.orientation,
              ...(underlying.logReference ? { logReference: underlying.logReference } : {}),
            },
          },
        });
      }
      for (const output of input.outputs) {
        const asset = await tx.mediaAsset.create({
          data: {
            kind: 'IMAGE_BRANDED',
            path: output.path,
            mimeType: 'image/png',
            sha256: output.sha256,
            width: output.width,
            height: output.height,
            metadata: {
              contentId: input.content.id,
              variantId: output.variant.id,
              templateId: output.variant.templateId,
            },
          },
        });
        await tx.contentVariant.update({
          where: { id: output.variant.id },
          data: { mediaAssetIds: { push: asset.id } },
        });
      }
      await tx.content.update({
        where: { id: input.content.id },
        data: { status: 'REVIEW', brandScore: 100 },
      });
      await tx.auditLog.create({
        data: {
          actor: 'image-worker',
          action: 'CONTENT_IMAGES_READY',
          entityType: 'Content',
          entityId: input.content.id,
          metadata: {
            outputs: input.outputs.length,
            underlyings: input.underlyings.length,
            models: [...new Set(input.underlyings.map((item) => item.model))],
          },
        },
      });
    });
  }

  async recordFailure(contentId: string, error: string): Promise<void> {
    await prisma.$transaction([
      prisma.content.update({ where: { id: contentId }, data: { status: 'DRAFT' } }),
      prisma.auditLog.create({
        data: {
          actor: 'image-worker',
          action: 'CONTENT_IMAGE_GENERATION_FAILED',
          entityType: 'Content',
          entityId: contentId,
          metadata: { error: error.slice(0, 10_000) },
        },
      }),
    ]);
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

export function templateForPlatform(platform: Platform): string {
  const templates: Record<Platform, string> = {
    INSTAGRAM: 'instagram-portrait',
    FACEBOOK: 'instagram-square',
    LINKEDIN: 'linkedin',
    YOUTUBE: 'youtube-thumbnail',
    X: 'x',
    TIKTOK: 'short-cover',
    THREADS: 'instagram-square',
  };
  return templates[platform];
}

function orientationFor(templateId?: string): 'square' | 'portrait' | 'landscape' {
  if (
    templateId?.includes('portrait') ||
    templateId?.includes('story') ||
    templateId === 'short-cover'
  )
    return 'portrait';
  if (['linkedin', 'x', 'youtube-thumbnail'].includes(templateId ?? '')) return 'landscape';
  return 'square';
}

async function writeAtomic(path: string, data: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, data, { flag: 'wx' });
  await rename(temporary, path);
}

async function defaultDependencies(): Promise<ImageGenerationDependencies> {
  const validation = await loadAndValidateBrandConfig();
  return {
    repository: new PrismaImageGenerationRepository(),
    generator: new CodexUnderlyingImageGenerator(),
    brand: validation.ready ? validation.config : undefined,
    generatedRoot: resolve(process.env.GENERATED_ROOT ?? './generated'),
    writeFile: writeAtomic,
    compose: composeBrandedImage,
    checksum: sha256File,
  };
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') return {};
  return value as Record<string, unknown>;
}

function visualDirectionPrompt(value: Record<string, unknown> | undefined): string {
  if (!value) return '';
  const labels: Record<string, string> = {
    builderMedium: 'Builder medium',
    visualConcept: 'Visual concept',
    scene: 'Scene',
    visualStory: 'Visual story',
    environment: 'Environment',
    subjects: 'Subjects',
    objects: 'Required objects',
    emotion: 'Desired emotion',
    visualMetaphor: 'Visual metaphor',
    prohibitedElements: 'Prohibited elements',
    composition: 'Platform composition',
    userGuidance: 'Reviewer guidance',
  };
  return Object.entries(labels)
    .flatMap(([key, label]) => {
      const item = value[key];
      if (typeof item === 'string' && item.trim()) return [`${label}: ${item.trim()}`];
      if (Array.isArray(item)) {
        const values = item.filter((entry): entry is string => typeof entry === 'string');
        return values.length ? [`${label}: ${values.join(', ')}`] : [];
      }
      return [];
    })
    .join('\n');
}
