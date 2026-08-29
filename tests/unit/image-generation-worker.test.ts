import { describe, expect, it, vi } from 'vitest';
import type { UnderlyingImageGenerator } from '../../packages/ai/src/index.js';
import type { BrandTemplate, ValidBrandConfig } from '../../packages/media/src/index.js';
import {
  processPendingImageGeneration,
  templateForPlatform,
  type ImageGenerationDependencies,
  type ImageGenerationRepository,
} from '../../apps/worker/src/image-generation.js';

const template: BrandTemplate = {
  id: 'instagram-portrait',
  width: 1080,
  height: 1350,
  safeArea: { top: 80, right: 80, bottom: 80, left: 80 },
  logo: { anchor: 'bottom-right', width: 160, margin: 64 },
  textArea: { x: 96, y: 96, width: 888, height: 900 },
  typography: { headline: 'headline', body: 'body' },
};

const landscapeTemplate: BrandTemplate = {
  ...template,
  id: 'linkedin',
  width: 1200,
  height: 627,
};

const brand: ValidBrandConfig = {
  colors: { background: '#001122', foreground: '#FFFFFF', accent: '#AA5500' },
  typography: { families: { primary: 'Official Sans' }, scale: { headline: 72, body: 36 } },
  logoPath: '/brand/official.png',
  templates: new Map([[template.id, template]]),
};

function dependencies(overrides: Partial<ImageGenerationDependencies> = {}) {
  const repository: ImageGenerationRepository = {
    loadPending: async () => [
      {
        id: 'content-1',
        coreIdea: 'Builders learn through iteration.',
        visualBrief: 'A real prototype on a workbench with room for a headline.',
        variants: [
          {
            id: 'variant-1',
            platform: 'INSTAGRAM',
            templateId: 'instagram-portrait',
            headline: 'Iteration leaves evidence',
            body: 'A project shows how a builder thinks.',
          },
        ],
      },
    ],
    markGenerating: vi.fn(async () => undefined),
    markComplete: vi.fn(async () => undefined),
    recordFailure: vi.fn(async () => undefined),
  };
  const generator: UnderlyingImageGenerator = {
    generate: vi.fn(async () => ({
      data: Buffer.from('underlying'),
      mimeType: 'image/png',
      model: 'codex-cli:test',
      trace: {
        provider: 'codex-cli',
        threadId: 'thread-test',
        model: 'test',
        logReference: 'ai-runs/test.jsonl',
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2, cachedInputTokens: 0 },
      },
    })),
  };
  return {
    repository,
    generator,
    brand,
    generatedRoot: '/generated',
    writeFile: vi.fn(async () => undefined),
    compose: vi.fn(async () => Buffer.from('branded')),
    checksum: vi.fn(async (path: string) => `sha:${path}`),
    ...overrides,
  } satisfies ImageGenerationDependencies;
}

describe('image generation worker', () => {
  it('generates a variant-specific underlying visual and deterministically composes its output', async () => {
    const deps = dependencies();
    await expect(processPendingImageGeneration(3, deps)).resolves.toEqual({
      considered: 1,
      completed: 1,
      failed: 0,
      blocked: 0,
      outputs: 1,
    });
    expect(deps.generator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        orientation: 'portrait',
        visualBrief: expect.stringContaining('workbench'),
      }),
    );
    expect(deps.compose).toHaveBeenCalledWith(
      expect.objectContaining({ brand, template, headline: 'Iteration leaves evidence' }),
    );
    expect(deps.repository.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        underlyings: [
          expect.objectContaining({
            orientation: 'portrait',
            variantId: 'variant-1',
            path: '/generated/images/content-1/underlying-variant-1.png',
          }),
        ],
        outputs: [expect.objectContaining({ path: '/generated/images/content-1/instagram.png' })],
      }),
    );
  });

  it('generates separate source artwork for different aspect-ratio families', async () => {
    const deps = dependencies({
      brand: {
        ...brand,
        templates: new Map([
          [template.id, template],
          [landscapeTemplate.id, landscapeTemplate],
        ]),
      },
    });
    deps.repository.loadPending = async () => [
      {
        id: 'content-1',
        coreIdea: 'Builders learn through iteration.',
        visualBrief: 'A real prototype on a workbench with room for a headline.',
        variants: [
          {
            id: 'variant-1',
            platform: 'INSTAGRAM',
            templateId: 'instagram-portrait',
            headline: 'Iteration leaves evidence',
          },
          {
            id: 'variant-2',
            platform: 'LINKEDIN',
            templateId: 'linkedin',
            headline: 'Iteration leaves evidence',
          },
        ],
      },
    ];

    await expect(processPendingImageGeneration(3, deps)).resolves.toMatchObject({
      completed: 1,
      outputs: 2,
    });
    expect(deps.generator.generate).toHaveBeenCalledTimes(2);
    expect(deps.generator.generate).toHaveBeenCalledWith(
      expect.objectContaining({ orientation: 'portrait' }),
    );
    expect(deps.generator.generate).toHaveBeenCalledWith(
      expect.objectContaining({ orientation: 'landscape' }),
    );
    expect(deps.repository.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        underlyings: expect.arrayContaining([
          expect.objectContaining({ orientation: 'portrait' }),
          expect.objectContaining({ orientation: 'landscape' }),
        ]),
      }),
    );
  });

  it('does not spend image-generation tokens when official branding is incomplete', async () => {
    const deps = dependencies({ brand: undefined });
    await expect(processPendingImageGeneration(3, deps)).resolves.toMatchObject({
      blocked: 1,
      completed: 0,
    });
    expect(deps.generator.generate).not.toHaveBeenCalled();
    expect(deps.repository.markGenerating).not.toHaveBeenCalled();
  });

  it('maps each network to a declared deterministic template', () => {
    expect(templateForPlatform('LINKEDIN')).toBe('linkedin');
    expect(templateForPlatform('YOUTUBE')).toBe('youtube-thumbnail');
    expect(templateForPlatform('TIKTOK')).toBe('short-cover');
  });
});
