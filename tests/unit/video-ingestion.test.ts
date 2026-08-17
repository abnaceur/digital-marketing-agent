import { describe, expect, it, vi } from 'vitest';
import {
  ingestStableVideos,
  registerVideo,
  type VideoIngestionDependencies,
  type VideoIngestionRepository,
} from '../../apps/worker/src/video-ingestion.js';
import type { StableVideo, VideoMetadata } from '../../packages/media/src/index.js';

const candidate: StableVideo = {
  path: '/safe/inbox/talk.mp4',
  filename: 'talk.mp4',
  size: 1_024,
  mtimeMs: 100,
};

const metadata: VideoMetadata = {
  durationMs: 60_000,
  width: 1920,
  height: 1080,
  aspectRatio: 16 / 9,
  frameRate: 30,
  codec: 'h264',
  audioCodec: 'aac',
  channels: 2,
  sampleRate: 48_000,
  bitrate: 2_000_000,
  rotation: 0,
  format: 'mov,mp4',
};

function dependencies(overrides: Partial<VideoIngestionDependencies> = {}) {
  const repository: VideoIngestionRepository = {
    findByPath: vi.fn(async () => null),
    findCanonicalByHash: vi.fn(async () => null),
    createDiscovered: vi.fn(async () => 'source-1'),
    createDuplicate: vi.fn(async () => 'duplicate-1'),
    createRejected: vi.fn(async () => 'rejected-1'),
  };
  return {
    repository,
    hash: vi.fn(async () => 'abc123'),
    probe: vi.fn(async () => metadata),
    assertUnchanged: vi.fn(async () => undefined),
    readSidecar: vi.fn(async () => ({
      platforms: ['YOUTUBE'],
      doNotUse: [],
      raw: 'Platforms: YouTube',
    })),
    ...overrides,
  } satisfies VideoIngestionDependencies;
}

describe('video ingestion', () => {
  it('probes valid content, verifies the original checksum, and preserves sidecar instructions', async () => {
    const deps = dependencies();
    await expect(registerVideo(candidate, deps)).resolves.toBe('discovered');
    expect(deps.assertUnchanged).toHaveBeenCalledWith(candidate.path, 'abc123');
    expect(deps.repository.createDiscovered).toHaveBeenCalledWith(
      expect.objectContaining({
        candidate,
        sha256: 'abc123',
        metadata,
        sidecar: expect.objectContaining({ platforms: ['YOUTUBE'] }),
      }),
    );
  });

  it('registers a duplicate record without probing or processing it', async () => {
    const deps = dependencies({
      repository: {
        ...dependencies().repository,
        findCanonicalByHash: vi.fn(async () => ({ id: 'canonical-1' })),
      },
    });
    await expect(registerVideo(candidate, deps)).resolves.toBe('duplicate');
    expect(deps.probe).not.toHaveBeenCalled();
    expect(deps.repository.createDuplicate).toHaveBeenCalledWith(
      expect.objectContaining({ canonicalSourceId: 'canonical-1', sha256: 'abc123' }),
    );
  });

  it('isolates invalid video content and continues processing the scan', async () => {
    const first = { ...candidate, path: '/safe/inbox/bad.mp4', filename: 'bad.mp4' };
    const deps = dependencies({
      probe: vi.fn(async (path) => {
        if (path.endsWith('bad.mp4')) throw new Error('No video stream');
        return metadata;
      }),
    });
    const scanner = { scan: async () => [first, candidate] };
    const result = await ingestStableVideos(scanner, deps);
    expect(result).toEqual({ discovered: 1, duplicate: 0, rejected: 1, existing: 0 });
    expect(deps.repository.createRejected).toHaveBeenCalledWith(
      expect.objectContaining({ candidate: first, error: 'No video stream' }),
    );
  });
});
