import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  sample_rate?: string;
  channels?: number;
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
}

interface ProbeResponse {
  format?: { duration?: string; bit_rate?: string; format_name?: string };
  streams?: ProbeStream[];
}

export interface VideoMetadata {
  durationMs: number;
  width: number;
  height: number;
  aspectRatio: number;
  frameRate: number;
  codec: string;
  audioCodec?: string;
  channels?: number;
  sampleRate?: number;
  bitrate?: number;
  rotation: number;
  format: string;
}

function fraction(value = '0/1'): number {
  const [rawNumerator, rawDenominator] = value.split('/');
  const numerator = Number(rawNumerator);
  const denominator = Number(rawDenominator);
  return denominator ? numerator / denominator : 0;
}

export async function probeVideo(
  path: string,
  ffprobePath = process.env.FFPROBE_PATH ?? 'ffprobe',
): Promise<VideoMetadata> {
  const { stdout } = await execFileAsync(ffprobePath, [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    path,
  ]);
  const probe = JSON.parse(stdout) as ProbeResponse;
  const video = probe.streams?.find((stream) => stream.codec_type === 'video');
  const audio = probe.streams?.find((stream) => stream.codec_type === 'audio');
  if (!video || !video.width || !video.height || !video.codec_name) {
    throw new Error(`FFprobe did not find a valid video stream in ${path}`);
  }
  const rotation =
    video.side_data_list?.find((item) => typeof item.rotation === 'number')?.rotation ??
    Number(video.tags?.rotate ?? 0);
  return {
    durationMs: Math.round(Number(probe.format?.duration ?? 0) * 1000),
    width: video.width,
    height: video.height,
    aspectRatio: video.width / video.height,
    frameRate: fraction(video.r_frame_rate),
    codec: video.codec_name,
    ...(audio?.codec_name ? { audioCodec: audio.codec_name } : {}),
    ...(audio?.channels === undefined ? {} : { channels: audio.channels }),
    ...(audio?.sample_rate ? { sampleRate: Number(audio.sample_rate) } : {}),
    ...(probe.format?.bit_rate ? { bitrate: Number(probe.format.bit_rate) } : {}),
    rotation,
    format: probe.format?.format_name ?? 'unknown',
  };
}
