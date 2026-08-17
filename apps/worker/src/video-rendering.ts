import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { timestampedTranscriptSchema, type TimestampedTranscript } from '@1122/ai';
import { prisma, type Prisma } from '@1122/database';
import {
  assertChecksumUnchanged,
  buildClipSrt,
  renderMasterShort,
  renderVerticalShort,
  sha256File,
} from '@1122/media';

export interface VideoRenderSource {
  clipId: string;
  sourceId: string;
  originalPath: string;
  originalSha256: string;
  transcriptPath: string;
  startMs: number;
  endMs: number;
  derivativeIndex: number;
  hook: string;
  totalScore: number;
}

export interface RenderedVideoPaths {
  directory: string;
  master: string;
  vertical: string;
  subtitles: string;
  metadata: string;
}

export interface VideoRenderingRepository {
  loadSelected(limit: number): Promise<VideoRenderSource[]>;
  markComplete(input: {
    source: VideoRenderSource;
    paths: RenderedVideoPaths;
    checksums: { master: string; vertical: string; subtitles: string };
  }): Promise<void>;
  recordFailure(clipId: string, error: string): Promise<void>;
}

export interface VideoBrandConfig {
  logoPath: string;
  subtitleFontName: string;
}

export interface VideoRenderingDependencies {
  repository: VideoRenderingRepository;
  brand: VideoBrandConfig | undefined;
  generatedRoot: string;
  readTranscript(path: string): Promise<TimestampedTranscript>;
  writeText(path: string, text: string): Promise<void>;
  renderMaster(input: Parameters<typeof renderMasterShort>[0]): Promise<void>;
  renderVertical(input: Parameters<typeof renderVerticalShort>[0]): Promise<void>;
  checksum(path: string): Promise<string>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
}

export async function processPendingVideoRenders(
  limit = 5,
  providedDependencies?: VideoRenderingDependencies,
): Promise<{ considered: number; rendered: number; failed: number; blocked: number }> {
  const dependencies = providedDependencies ?? (await defaultDependencies());
  const sources = await dependencies.repository.loadSelected(limit);
  const result = { considered: sources.length, rendered: 0, failed: 0, blocked: 0 };
  if (!dependencies.brand) return { ...result, blocked: sources.length };
  for (const source of sources) {
    const paths = derivativePaths(dependencies.generatedRoot, source);
    try {
      const transcript = await dependencies.readTranscript(source.transcriptPath);
      const subtitles = buildClipSrt(transcript.segments, source.startMs, source.endMs);
      await dependencies.writeText(paths.subtitles, subtitles);
      const renderInput = {
        sourcePath: source.originalPath,
        originalSha256: source.originalSha256,
        startMs: source.startMs,
        endMs: source.endMs,
        subtitlesPath: paths.subtitles,
        logoPath: dependencies.brand.logoPath,
        subtitleFontName: dependencies.brand.subtitleFontName,
      };
      await dependencies.renderMaster({ ...renderInput, outputPath: paths.master });
      await dependencies.renderVertical({ ...renderInput, outputPath: paths.vertical });
      await dependencies.writeText(
        paths.metadata,
        `${JSON.stringify(
          {
            sourceVideoId: source.sourceId,
            sourceClipId: source.clipId,
            clipStartMs: source.startMs,
            clipEndMs: source.endMs,
            hook: source.hook,
            totalScore: source.totalScore,
            master: paths.master,
            vertical: paths.vertical,
            subtitles: paths.subtitles,
          },
          null,
          2,
        )}\n`,
      );
      const checksums = {
        master: await dependencies.checksum(paths.master),
        vertical: await dependencies.checksum(paths.vertical),
        subtitles: await dependencies.checksum(paths.subtitles),
      };
      await dependencies.assertUnchanged(source.originalPath, source.originalSha256);
      await dependencies.repository.markComplete({ source, paths, checksums });
      result.rendered += 1;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.repository.recordFailure(source.clipId, message);
    }
  }
  return result;
}

export class PrismaVideoRenderingRepository implements VideoRenderingRepository {
  async loadSelected(limit: number): Promise<VideoRenderSource[]> {
    const selected = await prisma.videoClip.findMany({
      where: { status: 'SELECTED', source: { status: 'READY' } },
      select: { sourceId: true },
      distinct: ['sourceId'],
      take: limit,
    });
    if (selected.length === 0) return [];
    const clips = await prisma.videoClip.findMany({
      where: {
        sourceId: { in: selected.map((item) => item.sourceId) },
        status: { in: ['SELECTED', 'RENDERED'] },
      },
      include: { source: true },
      orderBy: [{ sourceId: 'asc' }, { startMs: 'asc' }],
    });
    const indexBySource = new Map<string, number>();
    return clips
      .flatMap((clip) => {
        const index = (indexBySource.get(clip.sourceId) ?? 0) + 1;
        indexBySource.set(clip.sourceId, index);
        if (clip.status !== 'SELECTED') return [];
        const metadata = jsonObject(clip.source.metadata);
        const transcriptPath = metadata.transcriptPath;
        if (typeof transcriptPath !== 'string') return [];
        return [
          {
            clipId: clip.id,
            sourceId: clip.sourceId,
            originalPath: clip.source.originalPath,
            originalSha256: clip.source.sha256,
            transcriptPath,
            startMs: clip.startMs,
            endMs: clip.endMs,
            derivativeIndex: index,
            hook: clip.hook,
            totalScore: clip.totalScore,
          },
        ];
      })
      .slice(0, limit);
  }

  async markComplete(input: {
    source: VideoRenderSource;
    paths: RenderedVideoPaths;
    checksums: { master: string; vertical: string; subtitles: string };
  }): Promise<void> {
    const lineage = {
      sourceVideoId: input.source.sourceId,
      sourceClipId: input.source.clipId,
      clipStartMs: input.source.startMs,
      clipEndMs: input.source.endMs,
    };
    await prisma.$transaction(async (tx) => {
      await tx.mediaAsset.createMany({
        data: [
          {
            kind: 'VIDEO_DERIVATIVE_MASTER',
            path: input.paths.master,
            mimeType: 'video/mp4',
            sha256: input.checksums.master,
            durationMs: input.source.endMs - input.source.startMs,
            sourceAssetId: input.source.sourceId,
            metadata: toJson({ ...lineage, format: 'master' }),
          },
          {
            kind: 'VIDEO_DERIVATIVE_VERTICAL',
            path: input.paths.vertical,
            mimeType: 'video/mp4',
            sha256: input.checksums.vertical,
            width: 1080,
            height: 1920,
            durationMs: input.source.endMs - input.source.startMs,
            sourceAssetId: input.source.sourceId,
            metadata: toJson({ ...lineage, format: 'vertical' }),
          },
          {
            kind: 'SUBTITLE',
            path: input.paths.subtitles,
            mimeType: 'application/x-subrip',
            sha256: input.checksums.subtitles,
            sourceAssetId: input.source.sourceId,
            metadata: toJson(lineage),
          },
        ],
        skipDuplicates: true,
      });
      await tx.videoClip.update({
        where: { id: input.source.clipId },
        data: { status: 'RENDERED', derivativePath: input.paths.vertical },
      });
      await tx.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_CLIP_RENDERED',
          entityType: 'VideoClip',
          entityId: input.source.clipId,
          metadata: toJson({ ...lineage, paths: input.paths }),
        },
      });
    });
  }

  async recordFailure(clipId: string, error: string): Promise<void> {
    await prisma.auditLog.create({
      data: {
        actor: 'video-worker',
        action: 'VIDEO_CLIP_RENDER_FAILED',
        entityType: 'VideoClip',
        entityId: clipId,
        metadata: { error: error.slice(0, 10_000) },
      },
    });
  }
}

export async function loadVideoBrandConfig(): Promise<VideoBrandConfig | undefined> {
  const rawLogoPath = process.env.BRAND_LOGO_PATH?.trim();
  const subtitleFontName = process.env.BRAND_SUBTITLE_FONT_NAME?.trim();
  if (!rawLogoPath || !subtitleFontName) return undefined;
  const logoPath = resolve(rawLogoPath);
  try {
    await access(logoPath);
  } catch {
    return undefined;
  }
  return { logoPath, subtitleFontName };
}

function derivativePaths(generatedRoot: string, source: VideoRenderSource): RenderedVideoPaths {
  const directory = resolve(
    generatedRoot,
    'videos',
    source.sourceId,
    `short-${String(source.derivativeIndex).padStart(3, '0')}`,
  );
  return {
    directory,
    master: resolve(directory, 'master.mp4'),
    vertical: resolve(directory, 'vertical.mp4'),
    subtitles: resolve(directory, 'subtitles.srt'),
    metadata: resolve(directory, 'metadata.json'),
  };
}

async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
  await rename(temporary, path);
}

async function defaultDependencies(): Promise<VideoRenderingDependencies> {
  const brand = await loadVideoBrandConfig();
  return {
    repository: new PrismaVideoRenderingRepository(),
    brand,
    generatedRoot: resolve(process.env.GENERATED_ROOT ?? './generated'),
    readTranscript: async (path) =>
      timestampedTranscriptSchema.parse(JSON.parse(await readFile(path, 'utf8'))),
    writeText: writeAtomic,
    renderMaster: renderMasterShort,
    renderVertical: renderVerticalShort,
    checksum: sha256File,
    assertUnchanged: assertChecksumUnchanged,
  };
}

function jsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') return {};
  return value as Record<string, unknown>;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
import { randomUUID } from 'node:crypto';
