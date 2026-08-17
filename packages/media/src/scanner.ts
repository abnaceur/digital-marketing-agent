import { readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

export const supportedVideoExtensions = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);

interface Observation {
  size: number;
  mtimeMs: number;
  firstSeenAt: number;
  stableScans: number;
}

export interface StableVideo {
  path: string;
  filename: string;
  size: number;
  mtimeMs: number;
}

export async function listVideoInboxFiles(inboxPath: string): Promise<StableVideo[]> {
  const entries = await readdir(inboxPath, { withFileTypes: true });
  const files: StableVideo[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !supportedVideoExtensions.has(extname(entry.name).toLowerCase()))
      continue;
    const path = join(inboxPath, entry.name);
    const info = await stat(path);
    files.push({ path, filename: entry.name, size: info.size, mtimeMs: info.mtimeMs });
  }
  return files;
}

export class VideoInboxScanner {
  private observations = new Map<string, Observation>();

  constructor(
    private readonly inboxPath: string,
    private readonly stableIntervalMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  async scan(): Promise<StableVideo[]> {
    const entries = await readdir(this.inboxPath, { withFileTypes: true });
    const discovered = new Set<string>();
    const stable: StableVideo[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !supportedVideoExtensions.has(extname(entry.name).toLowerCase()))
        continue;
      const path = join(this.inboxPath, entry.name);
      discovered.add(path);
      const info = await stat(path);
      const previous = this.observations.get(path);
      const unchanged = previous?.size === info.size && previous.mtimeMs === info.mtimeMs;
      const observation: Observation = unchanged
        ? { ...previous, stableScans: previous.stableScans + 1 }
        : { size: info.size, mtimeMs: info.mtimeMs, firstSeenAt: this.now(), stableScans: 1 };
      this.observations.set(path, observation);
      if (
        observation.stableScans >= 2 &&
        this.now() - observation.firstSeenAt >= this.stableIntervalMs
      ) {
        stable.push({ path, filename: entry.name, size: info.size, mtimeMs: info.mtimeMs });
      }
    }
    for (const path of this.observations.keys()) {
      if (!discovered.has(path)) this.observations.delete(path);
    }
    return stable;
  }
}
