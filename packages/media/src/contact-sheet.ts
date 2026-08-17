import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { assertChecksumUnchanged } from './hash.js';

const execFileAsync = promisify(execFile);

export async function createVideoContactSheet(input: {
  sourcePath: string;
  originalSha256: string;
  durationMs: number;
  outputPath: string;
  ffmpegPath?: string;
}): Promise<void> {
  if (input.durationMs <= 0) throw new Error('Video duration must be positive');
  await mkdir(dirname(input.outputPath), { recursive: true });
  const framesPerSecond = Math.max(0.001, 16 / (input.durationMs / 1_000));
  await execFileAsync(input.ffmpegPath ?? process.env.FFMPEG_PATH ?? 'ffmpeg', [
    '-nostdin',
    '-y',
    '-i',
    input.sourcePath,
    '-vf',
    `fps=${framesPerSecond.toFixed(6)},scale=320:-1,tile=4x4:padding=4:margin=4`,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    input.outputPath,
  ]);
  await assertChecksumUnchanged(input.sourcePath, input.originalSha256);
}
