import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { videoAnalysisSchema, type VideoAnalysis } from '@1122/ai';
import { prisma, type Prisma } from '@1122/database';
import {
  assertChecksumUnchanged,
  renderMasterShort,
  renderYoutubeThumbnail,
  sha256File,
} from '@1122/media';
import { loadVideoBrandConfig, type VideoBrandConfig } from './video-rendering.js';

export interface LongFormSource {
  id: string;
  originalPath: string;
  sha256: string;
  durationMs: number;
  metadata: Record<string, unknown>;
  analysis: VideoAnalysis;
}

export interface LongFormRepository {
  loadPending(limit: number): Promise<LongFormSource[]>;
  markComplete(input: {
    source: LongFormSource;
    paths: LongFormPaths;
    checksums: { video: string; thumbnail: string };
  }): Promise<void>;
  recordFailure(sourceId: string, error: string): Promise<void>;
}

export interface LongFormPaths {
  video: string;
  thumbnail: string;
  title: string;
  description: string;
  chapters: string;
}

export interface LongFormDependencies {
  repository: LongFormRepository;
  brand: VideoBrandConfig | undefined;
  generatedRoot: string;
  writeText(path: string, value: string): Promise<void>;
  renderVideo(input: Parameters<typeof renderMasterShort>[0]): Promise<void>;
  renderThumbnail(input: Parameters<typeof renderYoutubeThumbnail>[0]): Promise<void>;
  checksum(path: string): Promise<string>;
  assertUnchanged(path: string, checksum: string): Promise<void>;
}

export async function processPendingLongForm(
  limit = 2,
  providedDependencies?: LongFormDependencies,
): Promise<{ considered: number; rendered: number; failed: number; blocked: number }> {
  const dependencies = providedDependencies ?? (await defaultDependencies());
  const sources = await dependencies.repository.loadPending(limit);
  const result = { considered: sources.length, rendered: 0, failed: 0, blocked: 0 };
  if (!dependencies.brand) return { ...result, blocked: sources.length };
  for (const source of sources) {
    const paths = longFormPaths(dependencies.generatedRoot, source.id);
    try {
      await dependencies.writeText(paths.title, `${source.analysis.youtubeTitle.trim()}\n`);
      await dependencies.writeText(
        paths.description,
        `${source.analysis.youtubeDescription.trim()}\n`,
      );
      await dependencies.writeText(paths.chapters, buildChapters(source.analysis));
      await dependencies.renderVideo({
        sourcePath: source.originalPath,
        originalSha256: source.sha256,
        outputPath: paths.video,
        startMs: 0,
        endMs: source.durationMs,
        logoPath: dependencies.brand.logoPath,
      });
      await dependencies.renderThumbnail({
        sourcePath: source.originalPath,
        originalSha256: source.sha256,
        durationMs: source.durationMs,
        logoPath: dependencies.brand.logoPath,
        outputPath: paths.thumbnail,
      });
      const checksums = {
        video: await dependencies.checksum(paths.video),
        thumbnail: await dependencies.checksum(paths.thumbnail),
      };
      await dependencies.assertUnchanged(source.originalPath, source.sha256);
      await dependencies.repository.markComplete({ source, paths, checksums });
      result.rendered += 1;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.repository.recordFailure(source.id, message);
    }
  }
  return result;
}

export class PrismaLongFormRepository implements LongFormRepository {
  async loadPending(limit: number): Promise<LongFormSource[]> {
    const sources = await prisma.videoSource.findMany({
      where: { status: 'READY', durationMs: { not: null } },
      orderBy: { processedAt: 'asc' },
      take: limit * 5,
    });
    return sources
      .flatMap((source) => {
        const metadata = jsonObject(source.metadata);
        if (metadata.longFormRenderedAt || source.durationMs === null) return [];
        const parsed = videoAnalysisSchema.safeParse(metadata.analysis);
        if (!parsed.success || !parsed.data.longFormValue) return [];
        if (!parsed.data.youtubeTitle.trim() || !parsed.data.youtubeDescription.trim()) return [];
        return [
          {
            id: source.id,
            originalPath: source.originalPath,
            sha256: source.sha256,
            durationMs: source.durationMs,
            metadata,
            analysis: parsed.data,
          },
        ];
      })
      .slice(0, limit);
  }

  async markComplete(input: {
    source: LongFormSource;
    paths: LongFormPaths;
    checksums: { video: string; thumbnail: string };
  }): Promise<void> {
    const lineage = {
      sourceVideoId: input.source.id,
      clipStartMs: 0,
      clipEndMs: input.source.durationMs,
    };
    await prisma.$transaction([
      prisma.mediaAsset.create({
        data: {
          kind: 'VIDEO_LONG_FORM',
          path: input.paths.video,
          mimeType: 'video/mp4',
          sha256: input.checksums.video,
          durationMs: input.source.durationMs,
          sourceAssetId: input.source.id,
          metadata: toJson(lineage),
        },
      }),
      prisma.mediaAsset.create({
        data: {
          kind: 'YOUTUBE_THUMBNAIL',
          path: input.paths.thumbnail,
          mimeType: 'image/png',
          sha256: input.checksums.thumbnail,
          width: 1280,
          height: 720,
          sourceAssetId: input.source.id,
          metadata: toJson({ ...lineage, thumbnailBrief: input.source.analysis.thumbnailBrief }),
        },
      }),
      prisma.videoSource.update({
        where: { id: input.source.id },
        data: {
          metadata: toJson({
            ...input.source.metadata,
            longFormRenderedAt: new Date().toISOString(),
            longFormPaths: input.paths,
          }),
        },
      }),
      prisma.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_LONG_FORM_RENDERED',
          entityType: 'VideoSource',
          entityId: input.source.id,
          metadata: toJson({ ...lineage, paths: input.paths }),
        },
      }),
    ]);
  }

  async recordFailure(sourceId: string, error: string): Promise<void> {
    await prisma.auditLog.create({
      data: {
        actor: 'video-worker',
        action: 'VIDEO_LONG_FORM_RENDER_FAILED',
        entityType: 'VideoSource',
        entityId: sourceId,
        metadata: { error: error.slice(0, 10_000) },
      },
    });
  }
}

export function buildChapters(analysis: VideoAnalysis): string {
  return `${analysis.youtubeChapters
    .slice()
    .sort((left, right) => left.start - right.start)
    .map((chapter) => `${formatChapterTime(chapter.start)} ${chapter.title.trim()}`)
    .join('\n')}\n`;
}

function formatChapterTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3_600);
  const minutes = Math.floor((whole % 3_600) / 60);
  const remainder = whole % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function longFormPaths(generatedRoot: string, sourceId: string): LongFormPaths {
  const directory = resolve(generatedRoot, 'videos', sourceId, 'long-form');
  return {
    video: resolve(directory, 'youtube.mp4'),
    thumbnail: resolve(directory, 'thumbnail.png'),
    title: resolve(directory, 'title.txt'),
    description: resolve(directory, 'description.txt'),
    chapters: resolve(directory, 'chapters.txt'),
  };
}

async function defaultDependencies(): Promise<LongFormDependencies> {
  return {
    repository: new PrismaLongFormRepository(),
    brand: await loadVideoBrandConfig(),
    generatedRoot: resolve(process.env.GENERATED_ROOT ?? './generated'),
    writeText: async (path, value) => {
      await mkdir(dirname(path), { recursive: true });
      const temporary = `${path}.${randomUUID()}.tmp`;
      await writeFile(temporary, value, { encoding: 'utf8', flag: 'wx' });
      await rename(temporary, path);
    },
    renderVideo: renderMasterShort,
    renderThumbnail: renderYoutubeThumbnail,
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
