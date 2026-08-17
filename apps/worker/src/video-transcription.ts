import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { OpenAITranscriber, type TimestampedTranscript, type VideoTranscriber } from '@1122/ai';
import { prisma, type Prisma } from '@1122/database';
import { assertChecksumUnchanged, extractTranscriptionAudio } from '@1122/media';

export interface TranscriptionSource {
  id: string;
  originalPath: string;
  sha256: string;
}

export interface VideoTranscriptionRepository {
  loadPending(limit: number): Promise<TranscriptionSource[]>;
  markTranscribing(id: string): Promise<void>;
  markComplete(input: {
    id: string;
    language: string;
    transcriptPath: string;
    transcript: TimestampedTranscript;
  }): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
}

export interface VideoTranscriptionDependencies {
  repository: VideoTranscriptionRepository;
  transcriber: VideoTranscriber;
  extractAudio(input: {
    sourcePath: string;
    originalSha256: string;
    outputPath: string;
  }): Promise<void>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
  writeTranscript(path: string, transcript: TimestampedTranscript): Promise<void>;
  removeTemporary(path: string): Promise<void>;
  mediaRoot: string;
  generatedRoot: string;
}

export interface VideoTranscriptionRunResult {
  considered: number;
  completed: number;
  failed: number;
}

export async function processPendingTranscriptions(
  limit = 5,
  dependencies: VideoTranscriptionDependencies = defaultDependencies(),
): Promise<VideoTranscriptionRunResult> {
  const sources = await dependencies.repository.loadPending(limit);
  const result = { considered: sources.length, completed: 0, failed: 0 };
  for (const source of sources) {
    const audioPath = resolve(
      dependencies.generatedRoot,
      'videos',
      source.id,
      'processing',
      'audio.m4a',
    );
    const transcriptPath = resolve(
      dependencies.mediaRoot,
      'videos',
      'transcripts',
      `${source.id}.json`,
    );
    try {
      await dependencies.repository.markTranscribing(source.id);
      await dependencies.extractAudio({
        sourcePath: source.originalPath,
        originalSha256: source.sha256,
        outputPath: audioPath,
      });
      const transcript = await dependencies.transcriber.transcribe(audioPath);
      await dependencies.writeTranscript(transcriptPath, transcript);
      await dependencies.assertUnchanged(source.originalPath, source.sha256);
      await dependencies.repository.markComplete({
        id: source.id,
        language: transcript.language,
        transcriptPath,
        transcript,
      });
      result.completed += 1;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.repository.markFailed(source.id, message);
    } finally {
      await dependencies.removeTemporary(audioPath);
    }
  }
  return result;
}

export class PrismaVideoTranscriptionRepository implements VideoTranscriptionRepository {
  async loadPending(limit: number): Promise<TranscriptionSource[]> {
    return prisma.videoSource.findMany({
      where: { status: { in: ['DISCOVERED', 'TRANSCRIBING'] } },
      select: { id: true, originalPath: true, sha256: true },
      orderBy: { discoveredAt: 'asc' },
      take: limit,
    });
  }

  async markTranscribing(id: string): Promise<void> {
    await prisma.videoSource.update({ where: { id }, data: { status: 'TRANSCRIBING' } });
  }

  async markComplete(input: {
    id: string;
    language: string;
    transcriptPath: string;
    transcript: TimestampedTranscript;
  }): Promise<void> {
    const existing = await prisma.videoSource.findUnique({
      where: { id: input.id },
      select: { metadata: true },
    });
    const metadata = jsonObject(existing?.metadata);
    await prisma.$transaction([
      prisma.videoSource.update({
        where: { id: input.id },
        data: {
          status: 'ANALYSING',
          language: input.language,
          metadata: {
            ...metadata,
            transcriptPath: input.transcriptPath,
            transcriptSegmentCount: input.transcript.segments.length,
          },
        },
      }),
      prisma.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_TRANSCRIBED',
          entityType: 'VideoSource',
          entityId: input.id,
          metadata: {
            transcriptPath: input.transcriptPath,
            language: input.language,
            segments: input.transcript.segments.length,
          },
        },
      }),
    ]);
  }

  async markFailed(id: string, error: string): Promise<void> {
    await prisma.videoSource.update({
      where: { id },
      data: { status: 'FAILED', metadata: { transcriptionError: error.slice(0, 10_000) } },
    });
  }
}

async function writeTranscriptAtomic(
  path: string,
  transcript: TimestampedTranscript,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(transcript, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });
  await rename(temporaryPath, path);
}

function jsonObject(value: Prisma.JsonValue | null | undefined): Record<string, Prisma.JsonValue> {
  if (!value || Array.isArray(value) || typeof value !== 'object') return {};
  return value as Record<string, Prisma.JsonValue>;
}

function defaultDependencies(): VideoTranscriptionDependencies {
  return {
    repository: new PrismaVideoTranscriptionRepository(),
    transcriber: new OpenAITranscriber(),
    extractAudio: extractTranscriptionAudio,
    assertUnchanged: assertChecksumUnchanged,
    writeTranscript: writeTranscriptAtomic,
    removeTemporary: async (path) => rm(path, { force: true }),
    mediaRoot: resolve(process.env.MEDIA_ROOT ?? './materials'),
    generatedRoot: resolve(process.env.GENERATED_ROOT ?? './generated'),
  };
}
import { randomUUID } from 'node:crypto';
