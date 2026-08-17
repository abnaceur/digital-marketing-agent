import { readdir, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { prisma, type Prisma } from '@1122/database';
import {
  assertChecksumUnchanged,
  inspectImage,
  sha256File,
  supportedImageExtensions,
  type ImageMetadata,
  type StableVideo,
} from '@1122/media';
import { evolveInboxObservation } from './video-inbox.js';

export type StableImage = StableVideo;

export interface ImageInboxObservationRepository {
  reconcile(
    files: StableImage[],
    observedAt: Date,
    stableIntervalMs: number,
  ): Promise<StableImage[]>;
}

export interface ImageAssetRepository {
  findByPath(path: string): Promise<{ id: string } | null>;
  findByHash(sha256: string): Promise<{ id: string } | null>;
  createOriginal(input: {
    file: StableImage;
    sha256: string;
    metadata: ImageMetadata;
  }): Promise<string>;
  recordDuplicate(input: {
    file: StableImage;
    sha256: string;
    canonicalAssetId: string;
  }): Promise<void>;
  recordRejected(input: { file: StableImage; sha256: string; error: string }): Promise<void>;
}

export interface ImageInboxDependencies {
  observations: ImageInboxObservationRepository;
  assets: ImageAssetRepository;
  listFiles(path: string): Promise<StableImage[]>;
  hash(path: string): Promise<string>;
  inspect(path: string): Promise<ImageMetadata>;
  assertUnchanged(path: string, sha256: string): Promise<void>;
  inboxPath: string;
  stableIntervalMs: number;
  now(): Date;
}

export async function scanAndIngestImageInbox(
  providedDependencies?: ImageInboxDependencies,
): Promise<{
  observed: number;
  stable: number;
  discovered: number;
  duplicate: number;
  rejected: number;
  existing: number;
}> {
  const dependencies = providedDependencies ?? defaultDependencies();
  const files = await dependencies.listFiles(dependencies.inboxPath);
  const stable = await dependencies.observations.reconcile(
    files,
    dependencies.now(),
    dependencies.stableIntervalMs,
  );
  const result = {
    observed: files.length,
    stable: stable.length,
    discovered: 0,
    duplicate: 0,
    rejected: 0,
    existing: 0,
  };
  for (const file of stable) {
    if (await dependencies.assets.findByPath(file.path)) {
      result.existing += 1;
      continue;
    }
    const sha256 = await dependencies.hash(file.path);
    const duplicate = await dependencies.assets.findByHash(sha256);
    if (duplicate) {
      await dependencies.assets.recordDuplicate({ file, sha256, canonicalAssetId: duplicate.id });
      result.duplicate += 1;
      continue;
    }
    try {
      const metadata = await dependencies.inspect(file.path);
      await dependencies.assertUnchanged(file.path, sha256);
      await dependencies.assets.createOriginal({ file, sha256, metadata });
      result.discovered += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await dependencies.assets.recordRejected({ file, sha256, error: message });
      result.rejected += 1;
    }
  }
  return result;
}

export class PrismaImageInboxObservationRepository implements ImageInboxObservationRepository {
  async reconcile(
    files: StableImage[],
    observedAt: Date,
    stableIntervalMs: number,
  ): Promise<StableImage[]> {
    return prisma.$transaction(async (tx) => {
      const paths = files.map((file) => file.path);
      await tx.imageInboxObservation.deleteMany({
        where: paths.length ? { path: { notIn: paths } } : {},
      });
      const stable: StableImage[] = [];
      for (const file of files) {
        const prior = await tx.imageInboxObservation.findUnique({ where: { path: file.path } });
        const next = evolveInboxObservation(prior, file, observedAt);
        const observation = prior
          ? await tx.imageInboxObservation.update({
              where: { path: file.path },
              data: { filename: file.filename, ...next },
            })
          : await tx.imageInboxObservation.create({
              data: { path: file.path, filename: file.filename, ...next },
            });
        if (
          observation.stableScans >= 2 &&
          observedAt.getTime() - observation.firstSeenAt.getTime() >= stableIntervalMs
        )
          stable.push(file);
      }
      return stable;
    });
  }
}

export class PrismaImageAssetRepository implements ImageAssetRepository {
  async findByPath(path: string) {
    return prisma.mediaAsset.findFirst({ where: { path, isOriginal: true }, select: { id: true } });
  }

  async findByHash(sha256: string) {
    return prisma.mediaAsset.findFirst({
      where: { sha256, isOriginal: true },
      select: { id: true },
    });
  }

  async createOriginal(input: { file: StableImage; sha256: string; metadata: ImageMetadata }) {
    return prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: {
          kind: 'IMAGE_ORIGINAL',
          path: input.file.path,
          mimeType: input.metadata.mimeType,
          sha256: input.sha256,
          width: input.metadata.width,
          height: input.metadata.height,
          isOriginal: true,
          metadata: toJson({ filename: input.file.filename, ...input.metadata }),
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'image-worker',
          action: 'IMAGE_DISCOVERED',
          entityType: 'MediaAsset',
          entityId: asset.id,
          metadata: { path: input.file.path, sha256: input.sha256 },
        },
      });
      return asset.id;
    });
  }

  async recordDuplicate(input: { file: StableImage; sha256: string; canonicalAssetId: string }) {
    await prisma.auditLog.create({
      data: {
        actor: 'image-worker',
        action: 'IMAGE_DUPLICATE_DETECTED',
        entityType: 'MediaAsset',
        entityId: input.canonicalAssetId,
        metadata: { duplicatePath: input.file.path, sha256: input.sha256 },
      },
    });
  }

  async recordRejected(input: { file: StableImage; sha256: string; error: string }) {
    await prisma.auditLog.create({
      data: {
        actor: 'image-worker',
        action: 'IMAGE_REJECTED',
        entityType: 'MediaAsset',
        metadata: {
          path: input.file.path,
          sha256: input.sha256,
          error: input.error.slice(0, 10_000),
        },
      },
    });
  }
}

export async function listImageInboxFiles(path: string): Promise<StableImage[]> {
  const entries = await readdir(path, { withFileTypes: true });
  const files: StableImage[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !supportedImageExtensions.has(extname(entry.name).toLowerCase()))
      continue;
    const fullPath = join(path, entry.name);
    const info = await stat(fullPath);
    files.push({ path: fullPath, filename: entry.name, size: info.size, mtimeMs: info.mtimeMs });
  }
  return files;
}

function defaultDependencies(): ImageInboxDependencies {
  return {
    observations: new PrismaImageInboxObservationRepository(),
    assets: new PrismaImageAssetRepository(),
    listFiles: listImageInboxFiles,
    hash: sha256File,
    inspect: inspectImage,
    assertUnchanged: assertChecksumUnchanged,
    inboxPath: resolve(process.env.MEDIA_ROOT ?? './materials', 'images/inbox'),
    stableIntervalMs: Number(process.env.IMAGE_STABLE_INTERVAL_MS ?? 30_000),
    now: () => new Date(),
  };
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
