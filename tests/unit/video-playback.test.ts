import { describe, expect, it } from 'vitest';
import { parseByteRange, videoMimeType } from '../../apps/api/src/video-playback.js';

describe('video playback', () => {
  it('parses browser byte ranges and clamps their end to the file size', () => {
    expect(parseByteRange(undefined, 1_000)).toBeUndefined();
    expect(parseByteRange('bytes=100-199', 1_000)).toEqual({ start: 100, end: 199 });
    expect(parseByteRange('bytes=900-', 1_000)).toEqual({ start: 900, end: 999 });
    expect(parseByteRange('bytes=-100', 1_000)).toEqual({ start: 900, end: 999 });
    expect(parseByteRange('bytes=900-1200', 1_000)).toEqual({ start: 900, end: 999 });
  });

  it('rejects malformed, multiple, reversed, and out-of-bounds ranges', () => {
    expect(parseByteRange('items=0-10', 1_000)).toBe('invalid');
    expect(parseByteRange('bytes=0-10,20-30', 1_000)).toBe('invalid');
    expect(parseByteRange('bytes=200-100', 1_000)).toBe('invalid');
    expect(parseByteRange('bytes=1000-', 1_000)).toBe('invalid');
    expect(parseByteRange('bytes=-0', 1_000)).toBe('invalid');
  });

  it('returns browser-facing MIME types for supported source videos', () => {
    expect(videoMimeType('source.MP4')).toBe('video/mp4');
    expect(videoMimeType('source.mov')).toBe('video/quicktime');
    expect(videoMimeType('source.webm')).toBe('video/webm');
    expect(videoMimeType('source.mkv')).toBe('video/x-matroska');
  });
});
