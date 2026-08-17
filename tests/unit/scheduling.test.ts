import { describe, expect, it } from 'vitest';
import {
  parsePublishingTimes,
  schedulePlatformVariant,
  scheduledTimeForSlot,
} from '../../packages/shared/src/scheduling.js';

describe('publication scheduling', () => {
  it('maps daily slots from the marketing timezone to UTC', () => {
    expect(
      scheduledTimeForSlot(new Date('2026-08-14T00:00:00Z'), 1, 'Asia/Dubai').toISOString(),
    ).toBe('2026-08-14T05:00:00.000Z');
    expect(
      scheduledTimeForSlot(new Date('2026-08-14T00:00:00Z'), 3, 'Asia/Dubai').toISOString(),
    ).toBe('2026-08-14T14:00:00.000Z');
  });

  it('stagger platform variants and refuses stale schedule times', () => {
    const base = new Date('2026-08-14T05:00:00Z');
    expect(
      schedulePlatformVariant(base, 'LINKEDIN', new Date('2026-08-14T04:00:00Z'))?.toISOString(),
    ).toBe('2026-08-14T05:10:00.000Z');
    expect(schedulePlatformVariant(base, 'INSTAGRAM', new Date('2026-08-14T06:00:00Z'))).toBe(
      undefined,
    );
  });

  it('rejects malformed configured publishing times', () => {
    expect(parsePublishingTimes('08:30,17:45')).toEqual([
      { hour: 8, minute: 30 },
      { hour: 17, minute: 45 },
    ]);
    expect(() => parsePublishingTimes('25:00')).toThrow(/Invalid/);
  });
});
