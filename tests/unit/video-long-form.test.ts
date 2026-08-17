import { describe, expect, it, vi } from 'vitest';
import type { VideoAnalysis } from '../../packages/ai/src/index.js';
import {
  buildChapters,
  processPendingLongForm,
  type LongFormDependencies,
  type LongFormRepository,
  type LongFormSource,
} from '../../apps/worker/src/video-long-form.js';

const analysis: VideoAnalysis = {
  summary: 'A coherent long-form discussion about builder education and project evaluation.',
  primaryTopic: 'Builder education',
  secondaryTopics: [],
  speakers: ['Founder'],
  importantStatements: [],
  questions: [],
  arguments: [],
  technicalExplanations: [],
  emotionalMoments: [],
  strongHooks: [],
  relevanceTo1122: 'Directly relevant.',
  campaignRelevance: '',
  longFormValue: true,
  longFormRationale: 'The argument develops over time.',
  youtubeTitle: 'How builders learn to evaluate their own work',
  youtubeDescription: 'A practical discussion about projects, judgment, and verification.',
  youtubeChapters: [
    { start: 65, title: 'Verification' },
    { start: 0, title: 'Why projects matter' },
  ],
  thumbnailBrief: 'Founder reviewing a real project.',
  potentialShorts: [],
};

const source: LongFormSource = {
  id: 'source-1',
  originalPath: '/inbox/talk.mp4',
  sha256: 'original',
  durationMs: 120_000,
  metadata: { analysis },
  analysis,
};

function dependencies(overrides: Partial<LongFormDependencies> = {}) {
  const repository: LongFormRepository = {
    loadPending: async () => [source],
    markComplete: vi.fn(async () => undefined),
    recordFailure: vi.fn(async () => undefined),
  };
  return {
    repository,
    brand: { logoPath: '/brand/1122.png', subtitleFontName: 'Official Sans' },
    generatedRoot: '/generated',
    writeText: vi.fn(async () => undefined),
    renderVideo: vi.fn(async () => undefined),
    renderThumbnail: vi.fn(async () => undefined),
    checksum: vi.fn(async (path: string) => `sha:${path}`),
    assertUnchanged: vi.fn(async () => undefined),
    ...overrides,
  } satisfies LongFormDependencies;
}

describe('long-form YouTube preparation', () => {
  it('renders and stores the complete YouTube package with source lineage', async () => {
    const deps = dependencies();
    await expect(processPendingLongForm(2, deps)).resolves.toEqual({
      considered: 1,
      rendered: 1,
      failed: 0,
      blocked: 0,
    });
    expect(deps.writeText).toHaveBeenCalledWith(
      '/generated/videos/source-1/long-form/chapters.txt',
      '00:00 Why projects matter\n01:05 Verification\n',
    );
    expect(deps.renderVideo).toHaveBeenCalledWith(
      expect.objectContaining({ startMs: 0, endMs: 120_000, logoPath: '/brand/1122.png' }),
    );
    expect(deps.renderThumbnail).toHaveBeenCalledWith(
      expect.objectContaining({ outputPath: '/generated/videos/source-1/long-form/thumbnail.png' }),
    );
    expect(deps.repository.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({ source, checksums: expect.any(Object) }),
    );
    expect(deps.assertUnchanged).toHaveBeenCalledWith(source.originalPath, source.sha256);
  });

  it('blocks exports without approved brand assets', async () => {
    const deps = dependencies({ brand: undefined });
    await expect(processPendingLongForm(2, deps)).resolves.toMatchObject({
      blocked: 1,
      rendered: 0,
    });
    expect(deps.renderVideo).not.toHaveBeenCalled();
  });

  it('sorts and formats YouTube chapters', () => {
    expect(buildChapters(analysis)).toBe('00:00 Why projects matter\n01:05 Verification\n');
  });
});
