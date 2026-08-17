import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  scanAndIngestImageInbox,
  type ImageInboxDependencies,
} from '../../apps/worker/src/image-inbox.js';
import { inspectImage, sha256File } from '../../packages/media/src/index.js';

const paths: string[] = [];
afterEach(async () => {
  await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const file = { path: '/inbox/photo.png', filename: 'photo.png', size: 128, mtimeMs: 100 };

function dependencies(overrides: Partial<ImageInboxDependencies> = {}) {
  return {
    observations: { reconcile: vi.fn(async () => [file]) },
    assets: {
      findByPath: vi.fn(async () => null),
      findByHash: vi.fn(async () => null),
      createOriginal: vi.fn(async () => 'asset-1'),
      recordDuplicate: vi.fn(async () => undefined),
      recordRejected: vi.fn(async () => undefined),
    },
    listFiles: vi.fn(async () => [file]),
    hash: vi.fn(async () => 'sha-1'),
    inspect: vi.fn(async () => ({
      width: 1200,
      height: 800,
      format: 'png',
      mimeType: 'image/png',
      hasAlpha: false,
    })),
    assertUnchanged: vi.fn(async () => undefined),
    inboxPath: '/inbox',
    stableIntervalMs: 30_000,
    now: () => new Date('2026-08-14T00:01:00Z'),
    ...overrides,
  } satisfies ImageInboxDependencies;
}

describe('image inbox', () => {
  it('validates actual image content, registers metadata, and preserves the checksum', async () => {
    const deps = dependencies();
    await expect(scanAndIngestImageInbox(deps)).resolves.toMatchObject({
      discovered: 1,
      rejected: 0,
    });
    expect(deps.assertUnchanged).toHaveBeenCalledWith(file.path, 'sha-1');
    expect(deps.assets.createOriginal).toHaveBeenCalledWith(
      expect.objectContaining({
        file,
        sha256: 'sha-1',
        metadata: expect.objectContaining({ mimeType: 'image/png' }),
      }),
    );
  });

  it('records duplicates without inspecting or modifying them', async () => {
    const base = dependencies();
    const deps = dependencies({
      assets: { ...base.assets, findByHash: vi.fn(async () => ({ id: 'canonical-1' })) },
    });
    await expect(scanAndIngestImageInbox(deps)).resolves.toMatchObject({
      duplicate: 1,
      discovered: 0,
    });
    expect(deps.inspect).not.toHaveBeenCalled();
    expect(deps.assets.recordDuplicate).toHaveBeenCalledWith(
      expect.objectContaining({ canonicalAssetId: 'canonical-1' }),
    );
  });

  it('extracts dimensions and MIME from real content without changing the source', async () => {
    const directory = await mkdtemp(join(tmpdir(), '1122-image-'));
    paths.push(directory);
    const imagePath = join(directory, 'pixel.png');
    await writeFile(
      imagePath,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+3MxZ5wAAAABJRU5ErkJggg==',
        'base64',
      ),
    );
    const before = await sha256File(imagePath);
    await expect(inspectImage(imagePath)).resolves.toMatchObject({
      width: 1,
      height: 1,
      mimeType: 'image/png',
    });
    expect(await sha256File(imagePath)).toBe(before);
  });
});
