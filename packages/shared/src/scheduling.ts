import type { Platform } from './types.js';

const platformOffsets: Record<Platform, number> = {
  INSTAGRAM: 0,
  FACEBOOK: 5,
  LINKEDIN: 10,
  YOUTUBE: 0,
  X: 15,
  TIKTOK: 5,
  THREADS: 10,
};

export function parsePublishingTimes(value?: string): Array<{ hour: number; minute: number }> {
  const input = value?.trim() ? value.split(',') : ['09:00', '13:00', '18:00'];
  const times = input.map((entry) => {
    const match = /^(\d{1,2}):(\d{2})$/u.exec(entry.trim());
    if (!match) throw new Error(`Invalid publishing time: ${entry}`);
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) throw new Error(`Invalid publishing time: ${entry}`);
    return { hour, minute };
  });
  if (times.length === 0) throw new Error('At least one publishing time is required');
  return times;
}

export function scheduledTimeForSlot(
  planDate: Date,
  position: number,
  timezone: string,
  configuredTimes?: string,
): Date {
  const times = parsePublishingTimes(configuredTimes);
  const selected = times[Math.min(Math.max(position - 1, 0), times.length - 1)]!;
  return localDateTimeToUtc(planDate, selected.hour, selected.minute, timezone);
}

export function schedulePlatformVariant(
  base: Date,
  platform: Platform,
  now = new Date(),
): Date | undefined {
  const scheduled = new Date(base.getTime() + platformOffsets[platform] * 60_000);
  return scheduled.getTime() > now.getTime() + 5 * 60_000 ? scheduled : undefined;
}

function localDateTimeToUtc(date: Date, hour: number, minute: number, timezone: string): Date {
  const desired = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    hour,
    minute,
  );
  let candidate = desired;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(candidate));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const represented = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
    );
    candidate -= represented - desired;
  }
  return new Date(candidate);
}
