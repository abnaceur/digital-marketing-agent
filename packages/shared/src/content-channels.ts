import { platforms, type Platform } from './types.js';

export interface ContentChannelSettings {
  standard: Platform[];
  video: Platform[];
}

export const defaultContentChannels: ContentChannelSettings = {
  standard: ['INSTAGRAM', 'LINKEDIN', 'X'],
  video: ['INSTAGRAM', 'LINKEDIN', 'YOUTUBE', 'TIKTOK'],
};

export const standardContentPlatforms: Platform[] = [
  'INSTAGRAM',
  'FACEBOOK',
  'LINKEDIN',
  'X',
  'THREADS',
];

export const videoContentPlatforms: Platform[] = [...platforms];

export function normalizeContentChannels(value: unknown): ContentChannelSettings {
  if (!isRecord(value)) return cloneDefaults();
  return {
    standard: normalizeGroup(
      value.standard,
      standardContentPlatforms,
      defaultContentChannels.standard,
    ),
    video: normalizeGroup(value.video, videoContentPlatforms, defaultContentChannels.video),
  };
}

export function targetPlatformsForSource(value: unknown, sourceType: string): Platform[] {
  const configured = normalizeContentChannels(value);
  return sourceType === 'VIDEO' ? configured.video : configured.standard;
}

function normalizeGroup(value: unknown, allowed: Platform[], fallback: Platform[]): Platform[] {
  if (!Array.isArray(value)) return [...fallback];
  const allowedPlatforms = new Set<Platform>(allowed);
  const normalized = value.filter(
    (platform, index): platform is Platform =>
      typeof platform === 'string' &&
      allowedPlatforms.has(platform as Platform) &&
      value.indexOf(platform) === index,
  );
  return normalized.length ? normalized : [...fallback];
}

function cloneDefaults(): ContentChannelSettings {
  return {
    standard: [...defaultContentChannels.standard],
    video: [...defaultContentChannels.video],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
