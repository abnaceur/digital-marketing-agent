import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { assertChecksumUnchanged } from './hash.js';

const execFileAsync = promisify(execFile);

export async function extractTranscriptionAudio(input: {
  sourcePath: string;
  originalSha256: string;
  outputPath: string;
  ffmpegPath?: string;
}): Promise<void> {
  await mkdir(dirname(input.outputPath), { recursive: true });
  await execFileAsync(input.ffmpegPath ?? process.env.FFMPEG_PATH ?? 'ffmpeg', [
    '-nostdin',
    '-y',
    '-i',
    input.sourcePath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'aac',
    '-b:a',
    '64k',
    input.outputPath,
  ]);
  await assertChecksumUnchanged(input.sourcePath, input.originalSha256);
}
