import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import {
  probeVideo,
  renderMasterShort,
  renderVerticalShort,
  sha256File,
} from '../../packages/media/src/index.js';

const execFileAsync = promisify(execFile);
const paths: string[] = [];
afterEach(async () => {
  await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('video derivatives', () => {
  it('renders branded master and vertical derivatives while preserving the source checksum', async () => {
    const directory = await mkdtemp(join(tmpdir(), '1122-render-'));
    paths.push(directory);
    const sourcePath = join(directory, 'source.mp4');
    const logoPath = join(directory, 'logo.png');
    const subtitlesPath = join(directory, 'subtitles.srt');
    const masterPath = join(directory, 'master.mp4');
    const verticalPath = join(directory, 'vertical.mp4');
    await execFileAsync('ffmpeg', [
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=320x240:d=1.2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1.2',
      '-shortest',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-y',
      sourcePath,
    ]);
    await execFileAsync('ffmpeg', [
      '-f',
      'lavfi',
      '-i',
      'color=c=white@0.8:s=100x50',
      '-frames:v',
      '1',
      '-y',
      logoPath,
    ]);
    await writeFile(subtitlesPath, '1\n00:00:00,000 --> 00:00:01,000\nBuild and explain.\n');
    const checksum = await sha256File(sourcePath);
    const common = {
      sourcePath,
      originalSha256: checksum,
      startMs: 0,
      endMs: 1_000,
      subtitlesPath,
      logoPath,
    };
    await renderMasterShort({ ...common, outputPath: masterPath });
    await renderVerticalShort({ ...common, outputPath: verticalPath });
    expect(await sha256File(sourcePath)).toBe(checksum);
    await expect(probeVideo(masterPath)).resolves.toMatchObject({ width: 320, height: 240 });
    await expect(probeVideo(verticalPath)).resolves.toMatchObject({ width: 1080, height: 1920 });
  }, 90_000);
});
