import { basename, dirname, extname, join } from 'node:path';
import { prisma, type Prisma } from '@1122/database';
import {
  assertChecksumUnchanged,
  probeVideo,
  readVideoSidecar,
  sha256File,
  type StableVideo,
  type VideoInboxScanner,
  type VideoMetadata,
  type VideoSidecar,
} from '@1122/media';

export interface VideoIngestionRepository {
  findByPath(path: string): Promise<{ id: string } | null>;
  findCanonicalByHash(sha256: string): Promise<{ id: string } | null>;
  createDiscovered(input: {
    candidate: StableVideo;
    sha256: string;
    metadata: VideoMetadata;
    sidecar?: VideoSidecar;
  }): Promise<string>;
  createDuplicate(input: {
    candidate: StableVideo;
    sha256: string;
    canonicalSourceId: string;
  }): Promise<string>;
  createRejected(input: { candidate: StableVideo; sha256: string; error: string }): Promise<string>;
}

export interface VideoIngestionDependencies {
  repository: VideoIngestionRepository;
  hash(path: string): Promise<string>;
  probe(path: string): Promise<VideoMetadata>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
  readSidecar(path: string): Promise<VideoSidecar | undefined>;
}

export interface VideoIngestionResult {
  discovered: number;
  duplicate: number;
  rejected: number;
  existing: number;
}

export async function ingestStableVideos(
  scanner: Pick<VideoInboxScanner, 'scan'>,
  dependencies: VideoIngestionDependencies = defaultDependencies,
): Promise<VideoIngestionResult> {
  const candidates = await scanner.scan();
  const result: VideoIngestionResult = { discovered: 0, duplicate: 0, rejected: 0, existing: 0 };
  for (const candidate of candidates) {
    const status = await registerVideo(candidate, dependencies);
    result[status] += 1;
  }
  return result;
}

export async function registerVideo(
  candidate: StableVideo,
  dependencies: VideoIngestionDependencies = defaultDependencies,
): Promise<keyof VideoIngestionResult> {
  const existingPath = await dependencies.repository.findByPath(candidate.path);
  if (existingPath) return 'existing';
  const sha256 = await dependencies.hash(candidate.path);
  const duplicate = await dependencies.repository.findCanonicalByHash(sha256);
  if (duplicate) {
    await dependencies.repository.createDuplicate({
      candidate,
      sha256,
      canonicalSourceId: duplicate.id,
    });
    return 'duplicate';
  }
  try {
    const metadata = await dependencies.probe(candidate.path);
    await dependencies.assertUnchanged(candidate.path, sha256);
    const sidecar = await dependencies.readSidecar(sidecarPath(candidate.path));
    await dependencies.repository.createDiscovered({
      candidate,
      sha256,
      metadata,
      ...(sidecar ? { sidecar } : {}),
    });
    return 'discovered';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await dependencies.repository.createRejected({ candidate, sha256, error: message });
    return 'rejected';
  }
}

export class PrismaVideoIngestionRepository implements VideoIngestionRepository {
  async findByPath(path: string) {
    return prisma.videoSource.findUnique({ where: { originalPath: path }, select: { id: true } });
  }

  async findCanonicalByHash(sha256: string) {
    return prisma.videoSource.findFirst({
      where: { sha256, status: { not: 'DUPLICATE' } },
      select: { id: true },
      orderBy: { discoveredAt: 'asc' },
    });
  }

  async createDiscovered(input: {
    candidate: StableVideo;
    sha256: string;
    metadata: VideoMetadata;
    sidecar?: VideoSidecar;
  }) {
    return prisma.$transaction(async (tx) => {
      const source = await tx.videoSource.create({
        data: {
          originalFilename: input.candidate.filename,
          originalPath: input.candidate.path,
          sha256: input.sha256,
          status: 'DISCOVERED',
          durationMs: input.metadata.durationMs,
          width: input.metadata.width,
          height: input.metadata.height,
          metadata: toJson(input.metadata),
          ...(input.sidecar ? { sidecar: toJson(input.sidecar) } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_DISCOVERED',
          entityType: 'VideoSource',
          entityId: source.id,
          metadata: { sha256: input.sha256, filename: input.candidate.filename },
        },
      });
      return source.id;
    });
  }

  async createDuplicate(input: {
    candidate: StableVideo;
    sha256: string;
    canonicalSourceId: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const duplicate = await tx.videoSource.create({
        data: {
          originalFilename: input.candidate.filename,
          originalPath: input.candidate.path,
          sha256: input.sha256,
          status: 'DUPLICATE',
          metadata: { canonicalSourceId: input.canonicalSourceId },
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_DUPLICATE_DETECTED',
          entityType: 'VideoSource',
          entityId: duplicate.id,
          metadata: {
            canonicalSourceId: input.canonicalSourceId,
            duplicatePath: input.candidate.path,
            sha256: input.sha256,
          },
        },
      });
      return duplicate.id;
    });
  }

  async createRejected(input: { candidate: StableVideo; sha256: string; error: string }) {
    return prisma.$transaction(async (tx) => {
      const rejected = await tx.videoSource.create({
        data: {
          originalFilename: input.candidate.filename,
          originalPath: input.candidate.path,
          sha256: input.sha256,
          status: 'REJECTED',
          metadata: { validationError: input.error.slice(0, 10_000) },
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'video-worker',
          action: 'VIDEO_REJECTED',
          entityType: 'VideoSource',
          entityId: rejected.id,
          metadata: { reason: 'INVALID_VIDEO_CONTENT', error: input.error.slice(0, 10_000) },
        },
      });
      return rejected.id;
    });
  }
}

function sidecarPath(path: string): string {
  return join(dirname(path), `${basename(path, extname(path))}.md`);
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

const defaultDependencies: VideoIngestionDependencies = {
  repository: new PrismaVideoIngestionRepository(),
  hash: sha256File,
  probe: probeVideo,
  assertUnchanged: assertChecksumUnchanged,
  readSidecar: readVideoSidecar,
};
