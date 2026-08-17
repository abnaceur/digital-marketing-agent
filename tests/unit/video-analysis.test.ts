import { describe, expect, it, vi } from 'vitest';
import {
  CodexVideoAnalysisModel,
  selectClipCandidates,
  type CodexStructuredEngine,
  type VideoAnalysis,
} from '../../packages/ai/src/index.js';

function analysis(overrides: Partial<VideoAnalysis> = {}): VideoAnalysis {
  return {
    summary: 'The speaker explains why project work should expose judgment and verification.',
    primaryTopic: 'Builder evaluation',
    secondaryTopics: ['debugging'],
    speakers: ['Founder'],
    importantStatements: ['Generated code does not remove the need for judgment.'],
    questions: ['What evidence shows that a learner understands a system?'],
    arguments: ['Evaluation should include decisions and verification.'],
    technicalExplanations: ['Tests reveal whether generated code behaves as intended.'],
    emotionalMoments: [],
    strongHooks: ['Code is easy to generate. Judgment is still visible.'],
    relevanceTo1122: '1122 develops builders through project work.',
    campaignRelevance: '',
    longFormValue: true,
    longFormRationale: 'The full argument develops coherently.',
    youtubeTitle: 'How project evaluation changes with AI',
    youtubeDescription: 'A discussion about judgment, testing, and builder education.',
    youtubeChapters: [{ start: 0, title: 'Why evaluation changes' }],
    thumbnailBrief: 'Founder at a project review with one clear question.',
    potentialShorts: [
      {
        start: 10,
        end: 42,
        hook: 'Code is easy to generate. Judgment is still visible.',
        hookStrength: 90,
        contextIndependence: 90,
        clarity: 88,
        educationalValue: 90,
        relevanceTo1122: 90,
        originality: 85,
        audiovisualQuality: 80,
      },
    ],
    ...overrides,
  };
}

const transcript = {
  language: 'en',
  text: 'First thought. Main idea. Complete thought.',
  segments: [
    { start: 0, end: 8, text: 'First thought.' },
    { start: 10.2, end: 25, text: 'Main idea.' },
    { start: 25, end: 41.5, text: 'Complete thought.' },
  ],
};

describe('video analysis and clip selection', () => {
  it('snaps model suggestions to real transcript boundaries and applies the weighted threshold', () => {
    const clips = selectClipCandidates({ analysis: analysis(), transcript, durationMs: 60_000 });
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({
      startMs: 10_200,
      endMs: 41_500,
      transcript: 'Main idea. Complete thought.',
      totalScore: 89,
    });
  });

  it('honors authoritative sidecar exclusions and rejects weak or malformed clips', () => {
    expect(
      selectClipCandidates({
        analysis: analysis(),
        transcript,
        durationMs: 60_000,
        exclusions: ['00:00-00:40'],
      }),
    ).toEqual([]);
    const weak = analysis({
      potentialShorts: [{ ...analysis().potentialShorts[0]!, hookStrength: 10, clarity: 10 }],
    });
    expect(selectClipCandidates({ analysis: weak, transcript, durationMs: 60_000 })).toEqual([]);
  });

  it('sends the full transcript, sidecar, and visual contact sheet as strict structured input', async () => {
    const runStructured = vi.fn(async () => ({
      output: analysis(),
      trace: {
        provider: 'codex-cli' as const,
        threadId: 'thread-1',
        model: 'configured-default',
        logReference: 'ai-runs/2026-08-15/video.jsonl',
        usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30, cachedInputTokens: 4 },
      },
    }));
    const model = new CodexVideoAnalysisModel({
      engine: { runStructured } as unknown as CodexStructuredEngine,
    });
    await expect(
      model.analyse({
        sourceId: 'source-1',
        durationMs: 60_000,
        metadata: { width: 1920, height: 1080 },
        sidecar: { doNotUse: ['00:00-00:05'] },
        transcript,
        contactSheetDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
        context: '1122 develops builders.',
      }),
    ).resolves.toMatchObject({ primaryTopic: 'Builder evaluation' });
    const request = runStructured.mock.calls[0]?.[0];
    expect(request).toMatchObject({
      outputSchema: expect.objectContaining({ type: 'object', additionalProperties: false }),
      images: ['data:image/jpeg;base64,ZmFrZQ=='],
      prompt: expect.stringContaining('Main idea'),
    });
  });
});
