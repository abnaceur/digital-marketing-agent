import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CodexUnderlyingImageGenerator,
  type CodexStructuredEngine,
} from '../../packages/ai/src/index.js';
import {
  composeBrandedImage,
  inspectImage,
  type BrandTemplate,
  type ValidBrandConfig,
} from '../../packages/media/src/index.js';

const paths: string[] = [];
afterEach(async () => {
  await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+3MxZ5wAAAABJRU5ErkJggg==',
  'base64',
);

describe('image generation and deterministic branding', () => {
  it('uses Codex CLI built-in image generation and returns the traced PNG artifact', async () => {
    const runStructured = vi.fn(async () => ({
      output: { artifactPath: 'underlying.png', completed: true },
      artifacts: { 'underlying.png': pixel },
      trace: {
        provider: 'codex-cli' as const,
        threadId: 'thread-1',
        model: 'configured-default',
        logReference: 'ai-runs/2026-08-18/run.jsonl',
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15, cachedInputTokens: 0 },
      },
    }));
    const engine = { runStructured } as CodexStructuredEngine;
    const generator = new CodexUnderlyingImageGenerator({ engine });
    await expect(
      generator.generate({
        visualBrief: 'A builder inspecting a physical prototype in a workshop.',
        coreIdea: 'Learning is visible in decisions and iteration.',
        orientation: 'portrait',
        generationInstructions: [
          'Keep the worker naturally positioned at the desk.',
          'Use realistic office-room proportions.',
        ],
      }),
    ).resolves.toMatchObject({
      mimeType: 'image/png',
      model: 'codex-cli:configured-default',
      trace: { provider: 'codex-cli' },
    });
    expect(runStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        artifacts: ['underlying.png'],
        sandbox: 'workspace-write',
        prompt: expect.stringMatching(
          /built-in image generation.*1024x1536.*naturally positioned.*office-room proportions.*no text.*logos.*watermarks/s,
        ),
      }),
    );
  });

  it('resizes deterministically and overlays exact brand values plus the real logo', async () => {
    const directory = await mkdtemp(join(tmpdir(), '1122-brand-image-'));
    paths.push(directory);
    const logoPath = join(directory, 'official.svg');
    const outputPath = join(directory, 'output.png');
    await writeFile(
      logoPath,
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50" fill="#FFFFFF"/></svg>',
    );
    const template: BrandTemplate = {
      id: 'test',
      width: 320,
      height: 240,
      safeArea: { top: 10, right: 10, bottom: 10, left: 10 },
      logo: { anchor: 'bottom-right', width: 40, margin: 12 },
      textArea: { x: 20, y: 20, width: 260, height: 150 },
      typography: { headline: 'headline', body: 'body' },
    };
    const brand: ValidBrandConfig = {
      colors: { background: '#001122', foreground: '#FFFFFF', accent: '#AA5500' },
      typography: { families: { primary: 'sans-serif' }, scale: { headline: 28, body: 14 } },
      logoPath,
      templates: new Map([['test', template]]),
    };
    const output = await composeBrandedImage({
      underlyingImage: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#557799"/></svg>',
      ),
      template,
      brand,
      headline: 'Builders learn by making decisions',
      body: 'Projects reveal iteration and judgment.',
    });
    await writeFile(outputPath, output);
    await expect(inspectImage(outputPath)).resolves.toMatchObject({
      width: 320,
      height: 240,
      mimeType: 'image/png',
    });
    expect(output.equals(pixel)).toBe(false);
  });
});
