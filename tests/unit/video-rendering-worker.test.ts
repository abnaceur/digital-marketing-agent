import { describe, expect, it, vi } from 'vitest';
import {
  processPendingVideoRenders,
  type VideoRenderingDependencies,
  type VideoRenderingRepository,
  type VideoRenderSource,
} from '../../apps/worker/src/video-rendering.js';

const source: VideoRenderSource = {
  clipId: 'clip-1',
  sourceId: 'source-1',
  originalPath: '/inbox/talk.mp4',
  originalSha256: 'original-sha',
  transcriptPath: '/media/videos/transcripts/source-1.json',
  startMs: 10_000,
  endMs: 42_000,
  derivativeIndex: 1,
  hook: 'Builders verify what they make.',
  totalScore: 90,
};

function dependencies(overrides: Partial<VideoRenderingDependencies> = {}) {
  const repository: VideoRenderingRepository = {
    loadSelected: async () => [source],
    markComplete: vi.fn(async () => undefined),
    recordFailure: vi.fn(async () => undefined),
  };
  return {
    repository,
    brand: { logoPath: '/brand/logos/1122.png', subtitleFontName: 'Official Sans' },
    generatedRoot: '/generated',
    readTranscript: vi.fn(async () => ({
      language: 'en',
      text: 'Builders verify what they make.',
      segments: [
        { start: 10, end: 25, text: 'Builders verify' },
        { start: 25, end: 42, text: 'what they make.' },
      ],
    })),
    writeText: vi.fn(async () => undefined),
    renderMaster: vi.fn(async () => undefined),
    renderVertical: vi.fn(async () => undefined),
    checksum: vi.fn(async (path: string) => `sha:${path}`),
    assertUnchanged: vi.fn(async () => undefined),
    ...overrides,
  } satisfies VideoRenderingDependencies;
}

describe('video rendering worker', () => {
  it('creates the canonical derivative package with subtitles, branding, and lineage', async () => {
    const deps = dependencies();
    const result = await processPendingVideoRenders(5, deps);
    expect(result).toEqual({ considered: 1, rendered: 1, failed: 0, blocked: 0 });
    expect(deps.writeText).toHaveBeenCalledWith(
      '/generated/videos/source-1/short-001/subtitles.srt',
      expect.stringContaining('Builders verify'),
    );
    expect(deps.renderVertical).toHaveBeenCalledWith(
      expect.objectContaining({
        outputPath: '/generated/videos/source-1/short-001/vertical.mp4',
        logoPath: '/brand/logos/1122.png',
        subtitleFontName: 'Official Sans',
      }),
    );
    expect(deps.repository.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        source,
        paths: expect.objectContaining({
          metadata: '/generated/videos/source-1/short-001/metadata.json',
        }),
      }),
    );
    expect(deps.assertUnchanged).toHaveBeenCalledWith(source.originalPath, source.originalSha256);
  });

  it('blocks branded export when official brand assets are not configured', async () => {
    const deps = dependencies({ brand: undefined });
    await expect(processPendingVideoRenders(5, deps)).resolves.toEqual({
      considered: 1,
      rendered: 0,
      failed: 0,
      blocked: 1,
    });
    expect(deps.renderMaster).not.toHaveBeenCalled();
    expect(deps.repository.markComplete).not.toHaveBeenCalled();
  });
});
