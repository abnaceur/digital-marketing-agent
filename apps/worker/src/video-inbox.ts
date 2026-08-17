import { resolve } from 'node:path';
import { prisma } from '@1122/database';
import { listVideoInboxFiles, type StableVideo } from '@1122/media';
import {
  ingestStableVideos,
  type VideoIngestionDependencies,
  type VideoIngestionResult,
} from './video-ingestion.js';

export interface VideoInboxObservationRepository {
  reconcile(
    files: StableVideo[],
    observedAt: Date,
    stableIntervalMs: number,
  ): Promise<StableVideo[]>;
}

export interface VideoInboxRunDependencies {
  observations: VideoInboxObservationRepository;
  listFiles(path: string): Promise<StableVideo[]>;
  inboxPath: string;
  stableIntervalMs: number;
  now(): Date;
  ingestionDependencies?: VideoIngestionDependencies;
}

export interface VideoInboxRunResult extends VideoIngestionResult {
  observed: number;
  stable: number;
}

export interface InboxObservationState {
  size: bigint;
  mtimeMs: bigint;
  stableScans: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export function evolveInboxObservation(
  prior: InboxObservationState | null,
  file: StableVideo,
  observedAt: Date,
): InboxObservationState {
  const size = BigInt(file.size);
  const mtimeMs = BigInt(Math.round(file.mtimeMs));
  const unchanged = prior?.size === size && prior.mtimeMs === mtimeMs;
  return {
    size,
    mtimeMs,
    stableScans: unchanged && prior ? prior.stableScans + 1 : 1,
    firstSeenAt: unchanged && prior ? prior.firstSeenAt : observedAt,
    lastSeenAt: observedAt,
  };
}

export async function scanAndIngestVideoInbox(
  providedDependencies?: VideoInboxRunDependencies,
): Promise<VideoInboxRunResult> {
  const dependencies = providedDependencies ?? defaultDependencies();
  const files = await dependencies.listFiles(dependencies.inboxPath);
  const stable = await dependencies.observations.reconcile(
    files,
    dependencies.now(),
    dependencies.stableIntervalMs,
  );
  const ingestion = await ingestStableVideos(
    { scan: async () => stable },
    dependencies.ingestionDependencies,
  );
  return { observed: files.length, stable: stable.length, ...ingestion };
}

export class PrismaVideoInboxObservationRepository implements VideoInboxObservationRepository {
  async reconcile(
    files: StableVideo[],
    observedAt: Date,
    stableIntervalMs: number,
  ): Promise<StableVideo[]> {
    return prisma.$transaction(async (tx) => {
      const paths = files.map((file) => file.path);
      await tx.videoInboxObservation.deleteMany({
        where: paths.length ? { path: { notIn: paths } } : {},
      });
      const stable: StableVideo[] = [];
      for (const file of files) {
        const prior = await tx.videoInboxObservation.findUnique({ where: { path: file.path } });
        const next = evolveInboxObservation(prior, file, observedAt);
        const observation = prior
          ? await tx.videoInboxObservation.update({
              where: { path: file.path },
              data: { filename: file.filename, ...next },
            })
          : await tx.videoInboxObservation.create({
              data: {
                path: file.path,
                filename: file.filename,
                ...next,
              },
            });
        if (
          observation.stableScans >= 2 &&
          observedAt.getTime() - observation.firstSeenAt.getTime() >= stableIntervalMs
        ) {
          stable.push(file);
        }
      }
      return stable;
    });
  }
}

function defaultDependencies(): VideoInboxRunDependencies {
  return {
    observations: new PrismaVideoInboxObservationRepository(),
    listFiles: listVideoInboxFiles,
    inboxPath: resolve(process.env.MEDIA_ROOT ?? './materials', 'videos/inbox'),
    stableIntervalMs: Number(process.env.VIDEO_STABLE_INTERVAL_MS ?? 30_000),
    now: () => new Date(),
  };
}
