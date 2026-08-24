import type { AgentRun } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  AgentRunTracker,
  type AgentRunRepository,
  type CompleteAgentRunInput,
  type StartAgentRunInput,
} from '../../packages/database/src/agent-runs.js';
import { createMarketingActivities } from '../../apps/orchestrator/src/activities.js';

class RunRepository implements AgentRunRepository {
  starts: StartAgentRunInput[] = [];
  completions: CompleteAgentRunInput[] = [];

  async start(input: StartAgentRunInput): Promise<Pick<AgentRun, 'id'>> {
    this.starts.push(input);
    return { id: `run-${this.starts.length}` };
  }

  async complete(input: CompleteAgentRunInput): Promise<void> {
    this.completions.push(input);
  }

  async fail(): Promise<void> {}
}

describe('marketing activities', () => {
  it('executes completed domain services with AgentRun lineage', async () => {
    const repository = new RunRepository();
    const activities = createMarketingActivities({
      tracker: new AgentRunTracker(repository),
      dailyResearch: {
        run: async () => ({
          retrieved: 5,
          unique: 4,
          created: 4,
          updated: 0,
          verified: 3,
          discovered: 1,
          rejected: 0,
        }),
      },
      trendAnalysis: {
        run: async () => ({ considered: 4, qualified: 2, created: 2, updated: 0 }),
      },
      dailyPlan: { run: async () => ({ id: 'plan-1', created: true }) },
      contentGeneration: {
        run: async () => ({
          considered: 2,
          generated: 2,
          failed: 0,
          variantCount: 6,
          claimCount: 2,
          usage: { inputTokens: 200, outputTokens: 100, totalTokens: 300, cachedInputTokens: 20 },
        }),
      },
      originality: {
        run: async () => [{ contentId: 'content-1', score: 92, rejected: false }],
      },
      videoTranscription: {
        run: async () => ({ considered: 1, completed: 1, waiting: 0, failed: 0 }),
      },
      videoIngestion: {
        run: async () => ({
          observed: 1,
          stable: 1,
          discovered: 1,
          duplicate: 0,
          rejected: 0,
          existing: 0,
        }),
      },
      imageIngestion: {
        run: async () => ({
          observed: 1,
          stable: 1,
          discovered: 1,
          duplicate: 0,
          rejected: 0,
          existing: 0,
        }),
      },
      imageGeneration: {
        run: async () => ({ considered: 1, completed: 1, failed: 0, blocked: 0, outputs: 3 }),
      },
      editorialReview: { run: async () => ({ considered: 2, passed: 1, rejected: 1 }) },
      automaticSubmission: {
        run: async () => ({ approved: 1, submitted: 1, skipped: 0 }),
      },
      postizSubmission: {
        run: async () => ({
          considered: 2,
          submitted: 1,
          scheduled: 1,
          pending: 0,
          failed: 0,
          skipped: 0,
        }),
      },
      metricsSync: {
        run: async () => ({
          considered: 2,
          synchronized: 2,
          published: 1,
          metricSnapshots: 2,
          failed: 0,
        }),
      },
      performanceLearning: { run: async () => ({ samples: 25, insights: 4 }) },
      videoAnalysis: {
        run: async () => ({ considered: 1, completed: 1, failed: 0, selectedClips: 2 }),
      },
      videoRendering: {
        run: async () => ({ considered: 2, rendered: 2, failed: 0, blocked: 0 }),
      },
      videoLongForm: {
        run: async () => ({ considered: 1, rendered: 1, failed: 0, blocked: 0 }),
      },
    });

    await expect(activities.runDailyResearch()).resolves.toMatchObject({ verified: 3 });
    await expect(activities.runTrendAnalysis()).resolves.toMatchObject({ qualified: 2 });
    await expect(activities.runDailyPlan()).resolves.toMatchObject({ id: 'plan-1' });
    await expect(activities.runContentGeneration('plan:plan-1')).resolves.toMatchObject({
      generated: 2,
    });
    await expect(activities.runOriginality('plan:plan-1')).resolves.toEqual([
      expect.objectContaining({ score: 92 }),
    ]);
    await expect(activities.runVideoTranscription('video:pending')).resolves.toMatchObject({
      completed: 1,
    });
    await expect(activities.runVideoIngestion('video:inbox')).resolves.toMatchObject({
      discovered: 1,
    });
    await expect(activities.runImageIngestion('image:inbox')).resolves.toMatchObject({
      discovered: 1,
    });
    await expect(activities.runImageGeneration('plan:plan-1')).resolves.toMatchObject({
      outputs: 3,
    });
    await expect(activities.runEditorialReview('plan:plan-1')).resolves.toMatchObject({
      passed: 1,
      automaticSubmission: { approved: 1, submitted: 1, skipped: 0 },
    });
    await expect(activities.runPostizSubmission('approved')).resolves.toMatchObject({
      scheduled: 1,
    });
    await expect(activities.runMetricsSync()).resolves.toMatchObject({ metricSnapshots: 2 });
    await expect(activities.runPerformanceLearning()).resolves.toMatchObject({ insights: 4 });
    await expect(activities.runVideoAnalysis('video:pending')).resolves.toMatchObject({
      selectedClips: 2,
    });
    await expect(activities.runVideoRendering('video:pending')).resolves.toMatchObject({
      rendered: 2,
    });
    await expect(activities.runVideoLongForm('video:pending')).resolves.toMatchObject({
      rendered: 1,
    });
    expect(repository.starts.map((run) => run.type)).toEqual([
      'RESEARCH',
      'TREND_ANALYSIS',
      'STRATEGY',
      'COPYWRITING',
      'EDITORIAL',
      'VIDEO_ANALYSIS',
      'VIDEO_ANALYSIS',
      'IMAGE_GENERATION',
      'IMAGE_GENERATION',
      'EDITORIAL',
      'STRATEGY',
      'PERFORMANCE_ANALYSIS',
      'PERFORMANCE_ANALYSIS',
      'VIDEO_ANALYSIS',
      'VIDEO_ANALYSIS',
      'VIDEO_ANALYSIS',
    ]);
    expect(repository.completions.map((run) => run.outputReference)).toEqual([
      'research-items:4',
      'trends:2',
      'daily-plan:plan-1',
      'content:2',
      'originality:1',
      'video-stage:transcription',
      'video-stage:ingestion',
      'images:1',
      'content-images:3',
      'editorial:1:1',
      'postiz:1:1',
      'metrics:2',
      'insights:4',
      'video-stage:analysis',
      'video-stage:rendering',
      'video-stage:long_form',
    ]);
  });
});
