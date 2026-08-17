import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { probeVideo } from '../../packages/media/src/ffprobe.js';
import { sha256File } from '../../packages/media/src/hash.js';
import { VideoInboxScanner } from '../../packages/media/src/scanner.js';

const execFileAsync = promisify(execFile);
const tempPaths: string[] = [];
afterEach(async () =>
  Promise.all(tempPaths.splice(0).map((path) => rm(path, { recursive: true, force: true }))),
);

describe('video inbox', () => {
  it('delays partial files and ignores unsupported extensions', async () => {
    const path = await mkdtemp(join(tmpdir(), '1122-video-'));
    tempPaths.push(path);
    await writeFile(join(path, 'partial.mp4'), 'first');
    await writeFile(join(path, 'notes.txt'), 'ignored');
    let now = 0;
    const scanner = new VideoInboxScanner(path, 10, () => now);
    expect(await scanner.scan()).toEqual([]);
    await writeFile(join(path, 'partial.mp4'), 'still copying');
    now = 11;
    expect(await scanner.scan()).toEqual([]);
    now = 22;
    expect(await scanner.scan()).toHaveLength(1);
  });

  it('hashes and probes real MP4 content without changing it', async () => {
    const path = await mkdtemp(join(tmpdir(), '1122-probe-'));
    tempPaths.push(path);
    const video = join(path, 'sample.mp4');
    await execFileAsync('ffmpeg', [
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=320x240:d=0.2',
      '-f',
      'lavfi',
      '-i',
      'anullsrc',
      '-shortest',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-y',
      video,
    ]);
    const before = await sha256File(video);
    const metadata = await probeVideo(video);
    const after = await sha256File(video);
    expect(metadata).toMatchObject({ width: 320, height: 240, codec: 'h264' });
    expect(after).toBe(before);
    expect((await stat(video)).size).toBe((await readFile(video)).byteLength);
  });
});
