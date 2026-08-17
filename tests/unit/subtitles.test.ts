import { describe, expect, it } from 'vitest';
import { buildClipSrt, formatSrtTimestamp } from '../../packages/media/src/index.js';

describe('subtitle generation', () => {
  it('clips timestamped segments to derivative-relative SRT timing', () => {
    expect(
      buildClipSrt(
        [
          { start: 8, end: 12, text: 'Context before the cut' },
          { start: 12, end: 16.25, text: 'The complete idea' },
          { start: 20, end: 24, text: 'Outside' },
        ],
        10_000,
        18_000,
      ),
    ).toBe(
      '1\n00:00:00,000 --> 00:00:02,000\nContext before the cut\n\n2\n00:00:02,000 --> 00:00:06,250\nThe complete idea\n',
    );
  });

  it('formats hour-long timestamps without losing millisecond precision', () => {
    expect(formatSrtTimestamp(3_661_007)).toBe('01:01:01,007');
  });
});
