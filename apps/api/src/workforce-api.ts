import { createHash, timingSafeEqual } from 'node:crypto';

export const MARKETING_WORKFORCE_TASKS = Object.freeze([
  task(
    'daily-research',
    'Daily research',
    'Retrieve, verify, rank, and persist current research and trends.',
    'dailyResearchWorkflow',
  ),
  task(
    'daily-plan',
    'Daily content plan',
    'Build the quality-first content plan for the day.',
    'dailyPlanWorkflow',
  ),
  task(
    'generate-content',
    'Generate content',
    'Draft content variants and run originality and image generation.',
    'contentGenerationWorkflow',
    true,
  ),
  task(
    'editorial-review',
    'Editorial review',
    'Run voice, originality, brand, factual, and editorial checks.',
    'editorialReviewWorkflow',
    true,
  ),
  task(
    'process-videos',
    'Process videos',
    'Transcribe, analyse, render Shorts, and prepare long-form video.',
    'videoProcessingWorkflow',
    true,
  ),
  task(
    'sync-metrics',
    'Sync metrics',
    'Synchronize Postiz publication state and available performance metrics.',
    'metricsSyncWorkflow',
  ),
  task(
    'performance-learning',
    'Performance learning',
    'Generate sample-aware marketing insights from normalized metrics.',
    'dailyLearningWorkflow',
  ),
  task(
    'submit-approved',
    'Submit approved content',
    'Submit approved content and retry pending Postiz publications.',
    'postizSubmissionWorkflow',
    true,
  ),
] as const);

export type MarketingWorkforceTaskId = (typeof MARKETING_WORKFORCE_TASKS)[number]['id'];

export interface MarketingWorkforceTask {
  readonly id: MarketingWorkforceTaskId;
  readonly label: string;
  readonly description: string;
  readonly acceptsReference: boolean;
  readonly workflowType: string;
}

export interface MarketingWorkforceUpdate {
  readonly id: string;
  readonly type: string;
  readonly status: string;
  readonly summary: string;
  readonly occurredAt: string;
  readonly reference?: string;
}

function task(
  id: string,
  label: string,
  description: string,
  workflowType: string,
  acceptsReference = false,
) {
  return Object.freeze({ id, label, description, workflowType, acceptsReference });
}

export function workforceTask(id: string): MarketingWorkforceTask | undefined {
  return MARKETING_WORKFORCE_TASKS.find((item) => item.id === id);
}

export function validTaskReference(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 500 &&
    ![...value].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    })
  );
}

export function workforceTokenDecision(
  supplied: string | undefined,
  configured: string | undefined,
): { allowed: true } | { allowed: false; status: 401 | 503; error: string } {
  if (!configured || configured.length < 32) {
    return {
      allowed: false,
      status: 503,
      error: 'WORKFORCE_INTEGRATION_TOKEN is not configured',
    };
  }
  if (!supplied || !constantTimeEqual(supplied, configured)) {
    return { allowed: false, status: 401, error: 'Valid workforce credentials are required' };
  }
  return { allowed: true };
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left).digest();
  const rightDigest = createHash('sha256').update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}
