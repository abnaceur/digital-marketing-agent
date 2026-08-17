import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { assertChecksumUnchanged } from './hash.js';

const execFileAsync = promisify(execFile);

export interface RenderShortInput {
  sourcePath: string;
  originalSha256: string;
  outputPath: string;
  startMs: number;
  endMs: number;
  subtitlesPath?: string;
  logoPath?: string;
  subtitleFontName?: string;
  ffmpegPath?: string;
}

export async function renderMasterShort(input: RenderShortInput): Promise<void> {
  if (input.endMs <= input.startMs) throw new Error('Clip end must be after clip start');
  await mkdir(dirname(input.outputPath), { recursive: true });
  const filters: string[] = [];
  if (input.subtitlesPath) {
    filters.push(subtitleFilter(input.subtitlesPath, input.subtitleFontName));
  }
  const args = [
    '-nostdin',
    '-y',
    '-ss',
    (input.startMs / 1000).toFixed(3),
    '-t',
    ((input.endMs - input.startMs) / 1000).toFixed(3),
    '-i',
    input.sourcePath,
  ];
  if (input.logoPath) args.push('-i', input.logoPath);
  if (input.logoPath) {
    const base = filters.length ? `[0:v]${filters.join(',')}[base]` : '[0:v]null[base]';
    args.push(
      '-filter_complex',
      `${base};[1:v]scale=180:-1[logo];[base][logo]overlay=W-w-60:H-h-60`,
    );
  } else if (filters.length) {
    args.push('-vf', filters.join(','));
  }
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-movflags',
    '+faststart',
    input.outputPath,
  );
  await execFileAsync(input.ffmpegPath ?? process.env.FFMPEG_PATH ?? 'ffmpeg', args);
  await assertChecksumUnchanged(input.sourcePath, input.originalSha256);
}

export async function renderVerticalShort(input: RenderShortInput): Promise<void> {
  if (input.endMs <= input.startMs) throw new Error('Clip end must be after clip start');
  await mkdir(dirname(input.outputPath), { recursive: true });
  const filters = [
    'scale=1080:1920:force_original_aspect_ratio=decrease',
    'pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black',
  ];
  if (input.subtitlesPath) {
    filters.push(subtitleFilter(input.subtitlesPath, input.subtitleFontName));
  }
  const args = [
    '-nostdin',
    '-y',
    '-ss',
    (input.startMs / 1000).toFixed(3),
    '-t',
    ((input.endMs - input.startMs) / 1000).toFixed(3),
    '-i',
    input.sourcePath,
  ];
  if (input.logoPath) args.push('-i', input.logoPath);
  const complex = input.logoPath
    ? `[0:v]${filters.join(',')}[base];[1:v]scale=180:-1[logo];[base][logo]overlay=W-w-60:H-h-60`
    : filters.join(',');
  args.push(
    input.logoPath ? '-filter_complex' : '-vf',
    complex,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-movflags',
    '+faststart',
    input.outputPath,
  );
  await execFileAsync(input.ffmpegPath ?? process.env.FFMPEG_PATH ?? 'ffmpeg', args);
  await assertChecksumUnchanged(input.sourcePath, input.originalSha256);
}

function subtitleFilter(path: string, fontName?: string): string {
  const safePath = path.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  if (!fontName) return `subtitles='${safePath}'`;
  if (!/^[\p{L}\p{N} ._-]+$/u.test(fontName)) throw new Error('Invalid subtitle font name');
  return `subtitles='${safePath}':force_style='FontName=${fontName}'`;
}
