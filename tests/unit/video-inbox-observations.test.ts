import { describe, expect, it, vi } from 'vitest';
import {
  evolveInboxObservation,
  scanAndIngestVideoInbox,
  type VideoInboxObservationRepository,
  type VideoInboxRunDependencies,
} from '../../apps/worker/src/video-inbox.js';
import type { VideoIngestionDependencies } from '../../apps/worker/src/video-ingestion.js';

const file = { path: '/inbox/talk.mp4', filename: 'talk.mp4', size: 1_000, mtimeMs: 200 };

describe('durable video inbox observations', () => {
  it('requires unchanged observations and resets stability when the file changes', () => {
    const firstAt = new Date('2026-08-14T00:00:00Z');
    const first = evolveInboxObservation(null, file, firstAt);
    expect(first.stableScans).toBe(1);
    const second = evolveInboxObservation(first, file, new Date('2026-08-14T00:01:00Z'));
    expect(second).toMatchObject({ stableScans: 2, firstSeenAt: firstAt });
    const changedAt = new Date('2026-08-14T00:02:00Z');
    const changed = evolveInboxObservation(second, { ...file, size: 1_500 }, changedAt);
    expect(changed).toMatchObject({ stableScans: 1, firstSeenAt: changedAt });
  });

  it('passes only repository-confirmed stable files into ingestion', async () => {
    const observations: VideoInboxObservationRepository = {
      reconcile: vi.fn(async () => [file]),
    };
    const ingestionDependencies: VideoIngestionDependencies = {
      repository: {
        findByPath: vi.fn(async () => ({ id: 'already-registered' })),
        findCanonicalByHash: vi.fn(async () => null),
        createDiscovered: vi.fn(async () => 'new'),
        createDuplicate: vi.fn(async () => 'duplicate'),
        createRejected: vi.fn(async () => 'rejected'),
      },
      hash: vi.fn(async () => 'sha'),
      probe: vi.fn(async () => Promise.reject(new Error('must not probe existing'))),
      assertUnchanged: vi.fn(async () => undefined),
      readSidecar: vi.fn(async () => undefined),
    };
    const dependencies: VideoInboxRunDependencies = {
      observations,
      listFiles: async () => [file],
      inboxPath: '/inbox',
      stableIntervalMs: 30_000,
      now: () => new Date('2026-08-14T00:01:00Z'),
      ingestionDependencies,
    };
    await expect(scanAndIngestVideoInbox(dependencies)).resolves.toEqual({
      observed: 1,
      stable: 1,
      discovered: 0,
      duplicate: 0,
      rejected: 0,
      existing: 1,
    });
  });
});
