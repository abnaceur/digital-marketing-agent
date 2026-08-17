import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { assertChecksumUnchanged } from './hash.js';

const execFileAsync = promisify(execFile);

export async function renderYoutubeThumbnail(input: {
  sourcePath: string;
  originalSha256: string;
  durationMs: number;
  logoPath: string;
  outputPath: string;
  ffmpegPath?: string;
}): Promise<void> {
  await mkdir(dirname(input.outputPath), { recursive: true });
  const timestamp = Math.max(0, (input.durationMs / 1_000) * 0.2).toFixed(3);
  await execFileAsync(input.ffmpegPath ?? process.env.FFMPEG_PATH ?? 'ffmpeg', [
    '-nostdin',
    '-y',
    '-ss',
    timestamp,
    '-i',
    input.sourcePath,
    '-i',
    input.logoPath,
    '-filter_complex',
    '[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black[base];[1:v]scale=220:-1[logo];[base][logo]overlay=W-w-60:H-h-50',
    '-frames:v',
    '1',
    '-q:v',
    '2',
    input.outputPath,
  ]);
  await assertChecksumUnchanged(input.sourcePath, input.originalSha256);
}
