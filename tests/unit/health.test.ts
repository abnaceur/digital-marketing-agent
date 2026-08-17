import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseNetworkAddress, storageReady } from '../../apps/api/src/health.js';

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('health dependencies', () => {
  it('parses Temporal network addresses without confusing them with URLs', () => {
    expect(parseNetworkAddress('temporal:7233', 7233)).toEqual({ host: 'temporal', port: 7233 });
    expect(parseNetworkAddress('localhost', 7233)).toEqual({ host: 'localhost', port: 7233 });
  });

  it('checks actual local storage paths', async () => {
    const path = await mkdtemp(join(tmpdir(), '1122-health-'));
    temporary.push(path);
    expect(await storageReady([path])).toBe(true);
    expect(await storageReady([join(path, 'missing')])).toBe(false);
    await chmod(path, 0o700);
  });

  it('supports immutable source storage separately from writable generated storage', async () => {
    const source = await mkdtemp(join(tmpdir(), '1122-health-source-'));
    const generated = await mkdtemp(join(tmpdir(), '1122-health-generated-'));
    temporary.push(source, generated);
    expect(
      await storageReady([
        { path: source, writable: false },
        { path: generated, writable: true },
      ]),
    ).toBe(true);
  });
});
