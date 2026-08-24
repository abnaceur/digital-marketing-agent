import { describe, expect, it } from 'vitest';
import {
  ensureMarketingSchedules,
  marketingScheduleDefinitions,
  type MarketingScheduleDefinition,
  type ScheduleWriter,
} from '../../apps/orchestrator/src/schedules.js';

class MemoryScheduleWriter implements ScheduleWriter {
  definitions: MarketingScheduleDefinition[] = [];

  async upsert(definition: MarketingScheduleDefinition): Promise<'created'> {
    this.definitions.push(definition);
    return 'created';
  }
}

describe('marketing schedules', () => {
  it('defines the required daily sequence in the configured timezone', () => {
    const schedules = marketingScheduleDefinitions('Asia/Dubai', 'test-queue');
    expect(schedules.map(({ id, cron }) => ({ id, cron }))).toEqual([
      { id: '1122-video-inbox', cron: '* * * * *' },
      { id: '1122-image-inbox', cron: '* * * * *' },
      { id: '1122-video-processing', cron: '*/2 * * * *' },
      { id: '1122-daily-research', cron: '0 6 * * *' },
      { id: '1122-daily-plan', cron: '15 7 * * *' },
      { id: '1122-daily-content-generation', cron: '30 7 * * *' },
      { id: '1122-daily-editorial-review', cron: '30 8 * * *' },
      { id: '1122-daily-metrics-sync', cron: '0 5 * * *' },
      { id: '1122-image-generation-retry', cron: '*/15 * * * *' },
      { id: '1122-postiz-pending-retry', cron: '*/5 * * * *' },
      { id: '1122-daily-learning', cron: '30 5 * * *' },
    ]);
    expect(schedules.every((item) => item.timezone === 'Asia/Dubai')).toBe(true);
    expect(schedules.every((item) => item.taskQueue === 'test-queue')).toBe(true);
  });

  it('upserts every schedule through the writer', async () => {
    const writer = new MemoryScheduleWriter();
    const results = await ensureMarketingSchedules(writer);
    expect(writer.definitions).toHaveLength(11);
    expect(results).toHaveLength(11);
    expect(results.every((result) => result.status === 'created')).toBe(true);
  });

  it('allows each cron to be overridden or disabled through environment configuration', () => {
    const schedules = marketingScheduleDefinitions('UTC', 'queue', {
      MARKETING_SCHEDULE_POSTIZ_RETRY_CRON: '*/15 * * * *',
      MARKETING_SCHEDULE_VIDEO_INBOX_ENABLED: 'false',
    });
    expect(schedules.find((item) => item.id === '1122-postiz-pending-retry')?.cron).toBe(
      '*/15 * * * *',
    );
    expect(schedules.find((item) => item.id === '1122-video-inbox')?.enabled).toBe(false);
  });
});
