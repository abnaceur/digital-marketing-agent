import { ScheduleAlreadyRunning, ScheduleOverlapPolicy } from '@temporalio/client';
import type { Client, ScheduleDescription } from '@temporalio/client';

export interface MarketingScheduleDefinition {
  id: string;
  workflowType: string;
  cron: string;
  timezone: string;
  taskQueue: string;
  args: unknown[];
  summary: string;
  enabled?: boolean;
}

export function marketingScheduleDefinitions(
  timezone = process.env.MARKETING_TIMEZONE ?? 'Asia/Dubai',
  taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? '1122-marketing',
  env: NodeJS.ProcessEnv = process.env,
): MarketingScheduleDefinition[] {
  const schedules: Array<{ key: string; definition: MarketingScheduleDefinition }> = [
    {
      key: 'VIDEO_INBOX',
      definition: {
        id: '1122-video-inbox',
        workflowType: 'videoIngestionWorkflow',
        cron: scheduleCron(env, 'VIDEO_INBOX', '* * * * *'),
        timezone,
        taskQueue,
        args: ['scheduled-inbox-scan'],
        summary: 'Persist file observations and ingest stable videos from the inbox.',
      },
    },
    {
      key: 'IMAGE_INBOX',
      definition: {
        id: '1122-image-inbox',
        workflowType: 'imageIngestionWorkflow',
        cron: scheduleCron(env, 'IMAGE_INBOX', '* * * * *'),
        timezone,
        taskQueue,
        args: ['scheduled-image-inbox-scan'],
        summary: 'Persist file observations and ingest stable original images.',
      },
    },
    {
      key: 'VIDEO_PROCESSING',
      definition: {
        id: '1122-video-processing',
        workflowType: 'videoProcessingWorkflow',
        cron: scheduleCron(env, 'VIDEO_PROCESSING', '*/2 * * * *'),
        timezone,
        taskQueue,
        args: ['scheduled-video-processing'],
        summary: 'Transcribe, analyse, render Shorts, and prepare long-form video durably.',
      },
    },
    {
      key: 'DAILY_RESEARCH',
      definition: {
        id: '1122-daily-research',
        workflowType: 'dailyResearchWorkflow',
        cron: scheduleCron(env, 'DAILY_RESEARCH', '0 6 * * *'),
        timezone,
        taskQueue,
        args: [],
        summary: 'Retrieve, verify, rank, and persist daily research and trends.',
      },
    },
    {
      key: 'DAILY_PLAN',
      definition: {
        id: '1122-daily-plan',
        workflowType: 'dailyPlanWorkflow',
        cron: scheduleCron(env, 'DAILY_PLAN', '15 7 * * *'),
        timezone,
        taskQueue,
        args: [],
        summary: 'Create the quality-first daily content plan.',
      },
    },
    {
      key: 'DAILY_CONTENT_GENERATION',
      definition: {
        id: '1122-daily-content-generation',
        workflowType: 'contentGenerationWorkflow',
        cron: scheduleCron(env, 'DAILY_CONTENT_GENERATION', '30 7 * * *'),
        timezone,
        taskQueue,
        args: ['daily-plan'],
        summary: 'Draft content and platform variants from the daily plan.',
      },
    },
    {
      key: 'DAILY_EDITORIAL_REVIEW',
      definition: {
        id: '1122-daily-editorial-review',
        workflowType: 'editorialReviewWorkflow',
        cron: scheduleCron(env, 'DAILY_EDITORIAL_REVIEW', '30 8 * * *'),
        timezone,
        taskQueue,
        args: ['daily-plan'],
        summary: 'Run voice, originality, brand, fact, and editorial review.',
      },
    },
    {
      key: 'DAILY_METRICS_SYNC',
      definition: {
        id: '1122-daily-metrics-sync',
        workflowType: 'metricsSyncWorkflow',
        cron: scheduleCron(env, 'DAILY_METRICS_SYNC', '0 5 * * *'),
        timezone,
        taskQueue,
        args: [],
        summary: 'Synchronize publication state and available Postiz metrics.',
      },
    },
    {
      key: 'IMAGE_GENERATION_RETRY',
      definition: {
        id: '1122-image-generation-retry',
        workflowType: 'imageGenerationWorkflow',
        cron: scheduleCron(env, 'IMAGE_GENERATION_RETRY', '*/15 * * * *'),
        timezone,
        taskQueue,
        args: ['pending-retry'],
        summary: 'Retry draft content whose required generated media is still missing.',
      },
    },
    {
      key: 'POSTIZ_RETRY',
      definition: {
        id: '1122-postiz-pending-retry',
        workflowType: 'postizSubmissionWorkflow',
        cron: scheduleCron(env, 'POSTIZ_RETRY', '*/5 * * * *'),
        timezone,
        taskQueue,
        args: ['pending-retry'],
        summary: 'Submit approved content and retry Postiz-pending publications idempotently.',
      },
    },
    {
      key: 'DAILY_LEARNING',
      definition: {
        id: '1122-daily-learning',
        workflowType: 'dailyLearningWorkflow',
        cron: scheduleCron(env, 'DAILY_LEARNING', '30 5 * * *'),
        timezone,
        taskQueue,
        args: [],
        summary: 'Generate sample-aware marketing insights from normalized metrics.',
      },
    },
  ];
  return schedules.map(({ key, definition }) => {
    const enabled = scheduleEnabled(env, key);
    return enabled === undefined ? definition : { ...definition, enabled };
  });
}

function scheduleCron(env: NodeJS.ProcessEnv, key: string, fallback: string): string {
  return env[`MARKETING_SCHEDULE_${key}_CRON`]?.trim() || fallback;
}

function scheduleEnabled(env: NodeJS.ProcessEnv, key: string): boolean | undefined {
  const value = env[`MARKETING_SCHEDULE_${key}_ENABLED`]?.trim().toLowerCase();
  if (!value) return undefined;
  return value !== 'false';
}

export interface ScheduleWriter {
  upsert(definition: MarketingScheduleDefinition): Promise<'created' | 'updated'>;
}

export class TemporalScheduleWriter implements ScheduleWriter {
  constructor(private readonly client: Client) {}

  async upsert(definition: MarketingScheduleDefinition): Promise<'created' | 'updated'> {
    const options = scheduleOptions(definition);
    try {
      await this.client.schedule.create(options);
      return 'created';
    } catch (error) {
      if (!(error instanceof ScheduleAlreadyRunning)) throw error;
      const handle = this.client.schedule.getHandle(definition.id);
      await handle.update((previous: ScheduleDescription) => ({
        spec: options.spec,
        action: options.action,
        policies: options.policies,
        state:
          definition.enabled === undefined
            ? previous.state
            : {
                ...previous.state,
                paused: !definition.enabled,
                note: definition.enabled
                  ? ''
                  : 'Paused by MARKETING_SCHEDULE_*_ENABLED configuration',
              },
      }));
      return 'updated';
    }
  }
}

function scheduleOptions(definition: MarketingScheduleDefinition) {
  return {
    scheduleId: definition.id,
    spec: { cronExpressions: [definition.cron], timezone: definition.timezone },
    action: {
      type: 'startWorkflow' as const,
      workflowType: definition.workflowType,
      taskQueue: definition.taskQueue,
      args: definition.args,
      staticSummary: definition.summary,
      retry: { maximumAttempts: 3 },
    },
    policies: {
      overlap: ScheduleOverlapPolicy.SKIP,
      catchupWindow: '2 hours',
      pauseOnFailure: true,
    },
    ...(definition.enabled === undefined
      ? {}
      : {
          state: {
            paused: !definition.enabled,
            note: definition.enabled ? '' : 'Paused by MARKETING_SCHEDULE_*_ENABLED configuration',
          },
        }),
    memo: { owner: '1122-marketing-agent', purpose: definition.summary },
  };
}

export async function ensureMarketingSchedules(writer: ScheduleWriter) {
  const results: Array<{ id: string; status: 'created' | 'updated' }> = [];
  for (const definition of marketingScheduleDefinitions()) {
    results.push({ id: definition.id, status: await writer.upsert(definition) });
  }
  return results;
}
