import { readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  loadMarketingContext,
  CodexVideoAnalysisModel,
  selectClipCandidates,
  timestampedTranscriptSchema,
  type SelectedClip,
  type TimestampedTranscript,
  type VideoAnalysis,
  type VideoAnalysisModel,
} from '@1122/ai';
import { prisma, type Prisma } from '@1122/database';
import { assertChecksumUnchanged, createVideoContactSheet } from '@1122/media';

export interface VideoAnalysisSource {
  id: string;
  originalPath: string;
  sha256: string;
  durationMs: number;
  metadata: Record<string, unknown>;
  sidecar?: Record<string, unknown>;
  transcriptPath: string;
}

export interface VideoAnalysisRepository {
  loadPending(limit: number): Promise<VideoAnalysisSource[]>;
  markComplete(input: {
    source: VideoAnalysisSource;
    analysis: VideoAnalysis;
    clips: SelectedClip[];
  }): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
}

export interface VideoAnalysisDependencies {
  repository: VideoAnalysisRepository;
  model: VideoAnalysisModel;
  context: string;
  generatedRoot: string;
  createContactSheet(input: {
    sourcePath: string;
    originalSha256: string;
    durationMs: number;
    outputPath: string;
  }): Promise<void>;
  readTranscript(path: string): Promise<TimestampedTranscript>;
  readContactSheet(path: string): Promise<string>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
  removeTemporary(path: string): Promise<void>;
}

export async function processPendingVideoAnalysis(
  limit = 3,
  providedDependencies?: VideoAnalysisDependencies,
): Promise<{
  considered: number;
  completed: number;
  failed: number;
  selectedClips: number;
  logs?: string[];
}> {
  const dependencies = providedDependencies ?? (await defaultDependencies());
  const sources = await dependencies.repository.loadPending(limit);
  const result = { considered: sources.length, completed: 0, failed: 0, selectedClips: 0 };
  const logs: string[] = [];
  for (const source of sources) {
    const contactSheetPath = resolve(
      dependencies.generatedRoot,
      'videos',
      source.id,
      'processing',
      'contact-sheet.jpg',
    );
    try {
      const transcript = await dependencies.readTranscript(source.transcriptPath);
      await dependencies.createContactSheet({
        sourcePath: source.originalPath,
        originalSha256: source.sha256,
        durationMs: source.durationMs,
        outputPath: contactSheetPath,
      });
      const contactSheetDataUrl = await dependencies.readContactSheet(contactSheetPath);
      const analysis = await dependencies.model.analyse({
        sourceId: source.id,
        durationMs: source.durationMs,
        metadata: source.metadata,
        ...(source.sidecar ? { sidecar: source.sidecar } : {}),
        transcript,
        contactSheetDataUrl,
        context: dependencies.context,
      });
      if (analysis.trace) logs.push(analysis.trace.logReference);
      const exclusions = stringArray(source.sidecar?.doNotUse);
      const clips = selectClipCandidates({
        analysis,
        transcript,
        durationMs: source.durationMs,
        ...(exclusions.length ? { exclusions } : {}),
      });
      await dependencies.assertUnchanged(source.originalPath, source.sha256);
      await dependencies.repository.markComplete({ source, analysis, clips });
      result.completed += 1;
      result.selectedClips += clips.length;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.repository.markFailed(source.id, message);
    } finally {
      await dependencies.removeTemporary(contactSheetPath);
    }
  }
  return logs.length ? { ...result, logs } : result;
}

export class PrismaVideoAnalysisRepository implements VideoAnalysisRepository {
  async loadPending(limit: number): Promise<VideoAnalysisSource[]> {
    const sources = await prisma.videoSource.findMany({
      where: { status: 'ANALYSING', durationMs: { not: null } },
      orderBy: { discoveredAt: 'asc' },
      take: limit,
    });
    return sources.flatMap((source) => {
      const metadata = jsonObject(source.metadata);
      const transcriptPath = metadata.transcriptPath;
      if (typeof transcriptPath !== 'string' || source.durationMs === null) return [];
      const sidecar = jsonObject(source.sidecar);
      return [
        {
          id: source.id,
          originalPath: source.originalPath,
          sha256: source.sha256,
          durationMs: source.durationMs,
          metadata,
          ...(Object.keys(sidecar).length ? { sidecar } : {}),
          transcriptPath,
        },
      ];
    });
  }

  async markComplete(input: {
    source: VideoAnalysisSource;
    analysis: VideoAnalysis;
    clips: SelectedClip[];
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.videoClip.deleteMany({
        where: { sourceId: input.source.id, status: { in: ['CANDIDATE', 'SELECTED'] } },
      });
      for (const clip of input.clips) {
        await tx.videoClip.create({
          data: {
            sourceId: input.source.id,
            startMs: clip.startMs,
            endMs: clip.endMs,
            transcript: clip.transcript,
            hook: clip.hook,
            hookScore: clip.hookScore,
            independenceScore: clip.independenceScore,
            clarityScore: clip.clarityScore,
            educationalScore: clip.educationalScore,
            relevanceScore: clip.relevanceScore,
            originalityScore: clip.originalityScore,
            qualityScore: clip.qualityScore,
            totalScore: clip.totalScore,
            status: 'SELECTED',
          },
        });
      }
      await tx.videoSource.update({
        where: { id: input.source.id },
        data: {
          status: 'READY',
          summary: input.analysis.summary,
          processedAt: new Date(),
          metadata: toJson({
            ...input.source.metadata,
            analysis: input.analysis,
            selectedClipCount: input.clips.length,
          }),
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_READY',
          entityType: 'VideoSource',
          entityId: input.source.id,
          metadata: {
            selectedClips: input.clips.length,
            longFormValue: input.analysis.longFormValue,
          },
        },
      });
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    const source = await prisma.videoSource.findUnique({
      where: { id },
      select: { metadata: true },
    });
    await prisma.videoSource.update({
      where: { id },
      data: {
        status: 'FAILED',
        metadata: toJson({
          ...jsonObject(source?.metadata),
          analysisError: error.slice(0, 10_000),
        }),
      },
    });
  }
}

async function defaultDependencies(): Promise<VideoAnalysisDependencies> {
  return {
    repository: new PrismaVideoAnalysisRepository(),
    model: new CodexVideoAnalysisModel(),
    context: await loadMarketingContext(),
    generatedRoot: resolve(process.env.GENERATED_ROOT ?? './generated'),
    createContactSheet: createVideoContactSheet,
    readTranscript: async (path) =>
      timestampedTranscriptSchema.parse(JSON.parse(await readFile(path, 'utf8'))),
    readContactSheet: async (path) =>
      `data:image/jpeg;base64,${(await readFile(path)).toString('base64')}`,
    assertUnchanged: assertChecksumUnchanged,
    removeTemporary: async (path) => rm(path, { force: true }),
  };
}

function jsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') return {};
  return value as Record<string, unknown>;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
