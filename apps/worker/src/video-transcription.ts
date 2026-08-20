import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { normalizeTimestampedTranscript, type TimestampedTranscript } from '@1122/ai';
import { prisma, type Prisma } from '@1122/database';
import { assertChecksumUnchanged } from '@1122/media';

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
  markWaiting(id: string, message: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
}

export interface VideoTranscriptionDependencies {
  repository: VideoTranscriptionRepository;
  readTranscript(source: TranscriptionSource): Promise<TimestampedTranscript>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
  writeTranscript(path: string, transcript: TimestampedTranscript): Promise<void>;
  mediaRoot: string;
}

export interface VideoTranscriptionRunResult {
  considered: number;
  completed: number;
  waiting: number;
  failed: number;
}

export async function processPendingTranscriptions(
  limit = 5,
  dependencies: VideoTranscriptionDependencies = defaultDependencies(),
): Promise<VideoTranscriptionRunResult> {
  const sources = await dependencies.repository.loadPending(limit);
  const result = { considered: sources.length, completed: 0, waiting: 0, failed: 0 };
  for (const source of sources) {
    const transcriptPath = resolve(
      dependencies.mediaRoot,
      'videos',
      'transcripts',
      `${source.id}.json`,
    );
    try {
      await dependencies.repository.markTranscribing(source.id);
      const transcript = await dependencies.readTranscript(source);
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
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof TranscriptRequiredError) {
        result.waiting += 1;
        await dependencies.repository.markWaiting(source.id, message);
      } else {
        result.failed += 1;
        await dependencies.repository.markFailed(source.id, message);
      }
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

  async markWaiting(id: string, message: string): Promise<void> {
    const existing = await prisma.videoSource.findUnique({
      where: { id },
      select: { metadata: true },
    });
    await prisma.videoSource.update({
      where: { id },
      data: {
        status: 'TRANSCRIBING',
        metadata: {
          ...jsonObject(existing?.metadata),
          transcriptRequired: true,
          transcriptMessage: message.slice(0, 10_000),
        },
      },
    });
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
    readTranscript: readTranscriptSidecar,
    assertUnchanged: assertChecksumUnchanged,
    writeTranscript: writeTranscriptAtomic,
    mediaRoot: resolve(process.env.MEDIA_ROOT ?? './materials'),
  };
}

export class TranscriptRequiredError extends Error {}

export async function readTranscriptSidecar(
  source: TranscriptionSource,
): Promise<TimestampedTranscript> {
  const path = join(
    dirname(source.originalPath),
    `${basename(source.originalPath, extname(source.originalPath))}.transcript.json`,
  );
  try {
    return normalizeTimestampedTranscript(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new TranscriptRequiredError(
        `Timestamped transcript sidecar required: ${basename(path)}`,
      );
    }
    throw error;
  }
}
