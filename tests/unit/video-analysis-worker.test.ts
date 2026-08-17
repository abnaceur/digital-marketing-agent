import { describe, expect, it, vi } from 'vitest';
import type { VideoAnalysis, VideoAnalysisModel } from '../../packages/ai/src/index.js';
import {
  processPendingVideoAnalysis,
  type VideoAnalysisDependencies,
  type VideoAnalysisRepository,
  type VideoAnalysisSource,
} from '../../apps/worker/src/video-analysis.js';

const source: VideoAnalysisSource = {
  id: 'source-1',
  originalPath: '/inbox/talk.mp4',
  sha256: 'abc',
  durationMs: 60_000,
  metadata: { transcriptPath: '/media/videos/transcripts/source-1.json' },
  sidecar: { doNotUse: ['00:00-00:05'] },
  transcriptPath: '/media/videos/transcripts/source-1.json',
};

const transcript = {
  language: 'en',
  text: 'A complete builder insight that stands by itself.',
  segments: [
    { start: 10, end: 25, text: 'A complete builder insight' },
    { start: 25, end: 42, text: 'that stands by itself.' },
  ],
};

const analysis: VideoAnalysis = {
  summary: 'The complete discussion explains how builders demonstrate judgment through projects.',
  primaryTopic: 'Builder judgment',
  secondaryTopics: [],
  speakers: ['A'],
  importantStatements: [],
  questions: [],
  arguments: [],
  technicalExplanations: [],
  emotionalMoments: [],
  strongHooks: ['A complete builder insight'],
  relevanceTo1122: 'It directly supports project-based builder education.',
  campaignRelevance: '',
  longFormValue: false,
  longFormRationale: 'The source is best used as a short.',
  youtubeTitle: '',
  youtubeDescription: '',
  youtubeChapters: [],
  thumbnailBrief: '',
  potentialShorts: [
    {
      start: 10,
      end: 42,
      hook: 'A complete builder insight',
      hookStrength: 90,
      contextIndependence: 90,
      clarity: 90,
      educationalValue: 90,
      relevanceTo1122: 90,
      originality: 90,
      audiovisualQuality: 90,
    },
  ],
};

function dependencies(overrides: Partial<VideoAnalysisDependencies> = {}) {
  const repository: VideoAnalysisRepository = {
    loadPending: async () => [source],
    markComplete: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
  };
  const model: VideoAnalysisModel = { analyse: vi.fn(async () => analysis) };
  return {
    repository,
    model,
    context: '1122 develops builders.',
    generatedRoot: '/generated',
    createContactSheet: vi.fn(async () => undefined),
    readTranscript: vi.fn(async () => transcript),
    readContactSheet: vi.fn(async () => 'data:image/jpeg;base64,ZmFrZQ=='),
    assertUnchanged: vi.fn(async () => undefined),
    removeTemporary: vi.fn(async () => undefined),
    ...overrides,
  } satisfies VideoAnalysisDependencies;
}

describe('video analysis worker', () => {
  it('analyses the whole transcript and persists only selected, traceable clips', async () => {
    const deps = dependencies();
    const result = await processPendingVideoAnalysis(3, deps);
    expect(result).toEqual({ considered: 1, completed: 1, failed: 0, selectedClips: 1 });
    expect(deps.model.analyse).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceId: 'source-1',
        transcript,
        contactSheetDataUrl: expect.stringContaining('data:image/jpeg'),
      }),
    );
    expect(deps.repository.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        source,
        clips: [expect.objectContaining({ startMs: 10_000, endMs: 42_000, totalScore: 90 })],
      }),
    );
    expect(deps.assertUnchanged).toHaveBeenCalledWith(source.originalPath, source.sha256);
    expect(deps.removeTemporary).toHaveBeenCalledOnce();
  });

  it('records analysis failure and always cleans the contact sheet', async () => {
    const deps = dependencies({
      model: { analyse: vi.fn(async () => Promise.reject(new Error('analysis failed'))) },
    });
    await expect(processPendingVideoAnalysis(3, deps)).resolves.toMatchObject({ failed: 1 });
    expect(deps.repository.markFailed).toHaveBeenCalledWith('source-1', 'analysis failed');
    expect(deps.removeTemporary).toHaveBeenCalledOnce();
  });
});
