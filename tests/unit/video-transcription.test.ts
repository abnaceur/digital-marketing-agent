import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  processPendingTranscriptions,
  readTranscriptSidecar,
  type VideoTranscriptionDependencies,
  type VideoTranscriptionRepository,
} from '../../apps/worker/src/video-transcription.js';

const temporaryPaths: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

function repository(overrides: Partial<VideoTranscriptionRepository> = {}) {
  return {
    loadPending: async () => [{ id: 'source-1', originalPath: '/inbox/talk.mp4', sha256: 'abc' }],
    markTranscribing: vi.fn(async () => undefined),
    markComplete: vi.fn(async () => undefined),
    markWaiting: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    ...overrides,
  } satisfies VideoTranscriptionRepository;
}

describe('video transcription import', () => {
  it('writes a supplied timestamped transcript, verifies the original, and advances to analysis', async () => {
    const transcript = {
      language: 'en',
      text: 'Questions expose how a builder thinks.',
      segments: [
        { start: 2.1, end: 5.4, text: 'Questions expose how a builder thinks.', speaker: 'A' },
      ],
    };
    const repo = repository();
    const dependencies: VideoTranscriptionDependencies = {
      repository: repo,
      readTranscript: vi.fn(async () => transcript),
      assertUnchanged: vi.fn(async () => undefined),
      writeTranscript: vi.fn(async () => undefined),
      mediaRoot: '/media',
    };
    const result = await processPendingTranscriptions(5, dependencies);
    expect(result).toEqual({ considered: 1, completed: 1, waiting: 0, failed: 0 });
    expect(dependencies.writeTranscript).toHaveBeenCalledWith(
      '/media/videos/transcripts/source-1.json',
      transcript,
    );
    expect(dependencies.assertUnchanged).toHaveBeenCalledWith('/inbox/talk.mp4', 'abc');
    expect(repo.markComplete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'source-1', language: 'en' }),
    );
  });

  it('marks malformed transcript data as failed', async () => {
    const repo = repository();
    const dependencies: VideoTranscriptionDependencies = {
      repository: repo,
      readTranscript: vi.fn(async () => Promise.reject(new Error('invalid transcript'))),
      assertUnchanged: vi.fn(async () => undefined),
      writeTranscript: vi.fn(async () => undefined),
      mediaRoot: '/media',
    };
    await expect(processPendingTranscriptions(5, dependencies)).resolves.toEqual({
      considered: 1,
      completed: 0,
      waiting: 0,
      failed: 1,
    });
    expect(repo.markFailed).toHaveBeenCalledWith('source-1', 'invalid transcript');
  });

  it('waits without failing when the timestamped transcript sidecar is absent', async () => {
    const directory = await mkdtemp(join(tmpdir(), '1122-transcription-'));
    temporaryPaths.push(directory);
    const repo = repository({
      loadPending: async () => [
        { id: 'source-1', originalPath: join(directory, 'talk.mp4'), sha256: 'abc' },
      ],
    });
    const dependencies: VideoTranscriptionDependencies = {
      repository: repo,
      readTranscript: readTranscriptSidecar,
      assertUnchanged: vi.fn(async () => undefined),
      writeTranscript: vi.fn(async () => undefined),
      mediaRoot: '/media',
    };
    await expect(processPendingTranscriptions(5, dependencies)).resolves.toEqual({
      considered: 1,
      completed: 0,
      waiting: 1,
      failed: 0,
    });
    expect(repo.markWaiting).toHaveBeenCalledWith(
      'source-1',
      expect.stringContaining('talk.transcript.json'),
    );
    expect(repo.markFailed).not.toHaveBeenCalled();
  });

  it('normalizes a timestamped JSON sidecar without modifying the video', async () => {
    const directory = await mkdtemp(join(tmpdir(), '1122-transcription-'));
    temporaryPaths.push(directory);
    const videoPath = join(directory, 'talk.mp4');
    await writeFile(videoPath, 'original-video');
    await writeFile(
      join(directory, 'talk.transcript.json'),
      JSON.stringify({
        language: 'en',
        text: '',
        segments: [{ start: 0.2, end: 2.5, text: ' Build, test, explain. ', speaker: 'A' }],
      }),
    );
    await expect(
      readTranscriptSidecar({ id: 'source-1', originalPath: videoPath, sha256: 'abc' }),
    ).resolves.toEqual({
      language: 'en',
      text: 'Build, test, explain.',
      segments: [{ start: 0.2, end: 2.5, text: 'Build, test, explain.', speaker: 'A' }],
    });
  });
});
