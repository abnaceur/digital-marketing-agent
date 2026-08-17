import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type OpenAI from 'openai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAITranscriber, type VideoTranscriber } from '../../packages/ai/src/index.js';
import {
  processPendingTranscriptions,
  type VideoTranscriptionDependencies,
  type VideoTranscriptionRepository,
} from '../../apps/worker/src/video-transcription.js';

const temporaryPaths: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('video transcription', () => {
  it('writes timestamped transcripts, verifies the original, and advances to analysis', async () => {
    const markComplete = vi.fn(async () => undefined);
    const repository: VideoTranscriptionRepository = {
      loadPending: async () => [{ id: 'source-1', originalPath: '/inbox/talk.mp4', sha256: 'abc' }],
      markTranscribing: vi.fn(async () => undefined),
      markComplete,
      markFailed: vi.fn(async () => undefined),
    };
    const transcript = {
      language: 'en',
      text: 'Questions expose how a builder thinks.',
      segments: [
        { start: 2.1, end: 5.4, text: 'Questions expose how a builder thinks.', speaker: 'A' },
      ],
    };
    const transcriber: VideoTranscriber = { transcribe: vi.fn(async () => transcript) };
    const dependencies: VideoTranscriptionDependencies = {
      repository,
      transcriber,
      extractAudio: vi.fn(async () => undefined),
      assertUnchanged: vi.fn(async () => undefined),
      writeTranscript: vi.fn(async () => undefined),
      removeTemporary: vi.fn(async () => undefined),
      mediaRoot: '/media',
      generatedRoot: '/generated',
    };
    const result = await processPendingTranscriptions(5, dependencies);
    expect(result).toEqual({ considered: 1, completed: 1, failed: 0 });
    expect(dependencies.writeTranscript).toHaveBeenCalledWith(
      '/media/videos/transcripts/source-1.json',
      transcript,
    );
    expect(dependencies.assertUnchanged).toHaveBeenCalledWith('/inbox/talk.mp4', 'abc');
    expect(markComplete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'source-1', language: 'en' }),
    );
  });

  it('marks a failed transcription and still removes temporary audio', async () => {
    const markFailed = vi.fn(async () => undefined);
    const removeTemporary = vi.fn(async () => undefined);
    const repository: VideoTranscriptionRepository = {
      loadPending: async () => [{ id: 'source-1', originalPath: '/inbox/talk.mp4', sha256: 'abc' }],
      markTranscribing: vi.fn(async () => undefined),
      markComplete: vi.fn(async () => undefined),
      markFailed,
    };
    const dependencies: VideoTranscriptionDependencies = {
      repository,
      transcriber: {
        transcribe: vi.fn(async () => Promise.reject(new Error('transcription unavailable'))),
      },
      extractAudio: vi.fn(async () => undefined),
      assertUnchanged: vi.fn(async () => undefined),
      writeTranscript: vi.fn(async () => undefined),
      removeTemporary,
      mediaRoot: '/media',
      generatedRoot: '/generated',
    };
    await expect(processPendingTranscriptions(5, dependencies)).resolves.toMatchObject({
      failed: 1,
    });
    expect(markFailed).toHaveBeenCalledWith('source-1', 'transcription unavailable');
    expect(removeTemporary).toHaveBeenCalledOnce();
  });

  it('maps diarized OpenAI segments and rejects timestamp-incompatible models', async () => {
    const path = await mkdtemp(join(tmpdir(), '1122-transcription-'));
    temporaryPaths.push(path);
    const audioPath = join(path, 'audio.m4a');
    await writeFile(audioPath, 'audio');
    const create = vi.fn(async () => ({
      text: 'Build, test, explain.',
      segments: [{ start: 0.2, end: 2.5, text: ' Build, test, explain. ', speaker: 'A' }],
    }));
    const client = { audio: { transcriptions: { create } } } as unknown as OpenAI;
    const transcriber = new OpenAITranscriber({ client, model: 'gpt-4o-transcribe-diarize' });
    await expect(transcriber.transcribe(audioPath)).resolves.toEqual({
      language: 'unknown',
      text: 'Build, test, explain.',
      segments: [{ start: 0.2, end: 2.5, text: 'Build, test, explain.', speaker: 'A' }],
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-4o-transcribe-diarize',
        response_format: 'diarized_json',
        chunking_strategy: 'auto',
      }),
    );
    const incompatible = new OpenAITranscriber({ client, model: 'gpt-4o-mini-transcribe' });
    await expect(incompatible.transcribe(audioPath)).rejects.toThrow(
      /cannot provide required segment timestamps/,
    );
  });
});
