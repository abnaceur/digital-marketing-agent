import { proxyActivities } from '@temporalio/workflow';

export interface MarketingActivities {
  runDailyResearch(): Promise<unknown>;
  runTrendAnalysis(): Promise<unknown>;
  runDailyPlan(): Promise<{ id: string; created: boolean; contentIds: string[] }>;
  runContentGeneration(reference?: string): Promise<unknown>;
  runOriginality(reference?: string): Promise<unknown>;
  runVideoTranscription(reference?: string): Promise<unknown>;
  runVideoIngestion(reference?: string): Promise<unknown>;
  runImageIngestion(reference?: string): Promise<unknown>;
  runImageGeneration(reference?: string): Promise<unknown>;
  runEditorialReview(reference?: string): Promise<unknown>;
  prepareAutomaticRegeneration(reference?: string): Promise<{
    retry: boolean;
    attempt: number;
    reason: string;
    contentId?: string;
  }>;
  runPostizSubmission(reference?: string): Promise<unknown>;
  runMetricsSync(): Promise<unknown>;
  runPerformanceLearning(): Promise<unknown>;
  runVideoAnalysis(reference?: string): Promise<unknown>;
  runVideoRendering(reference?: string): Promise<unknown>;
  runVideoLongForm(reference?: string): Promise<unknown>;
}

const {
  runDailyResearch,
  runTrendAnalysis,
  runDailyPlan,
  runContentGeneration,
  runOriginality,
  runVideoTranscription,
  runVideoIngestion,
  runImageIngestion,
  runImageGeneration,
  runEditorialReview,
  prepareAutomaticRegeneration,
  runPostizSubmission,
  runMetricsSync,
  runPerformanceLearning,
  runVideoAnalysis,
  runVideoRendering,
  runVideoLongForm,
} = proxyActivities<MarketingActivities>({
  startToCloseTimeout: '30 minutes',
  retry: { maximumAttempts: 5, initialInterval: '10 seconds', backoffCoefficient: 2 },
});

async function recoverRejectedContent(reference?: string) {
  const attempts = [];
  while (true) {
    const recovery = await prepareAutomaticRegeneration(reference);
    if (!recovery.retry) return { attempts, final: recovery };
    const retryReference = `content:${recovery.contentId}`;
    const generation = await runContentGeneration(retryReference);
    const originality = await runOriginality(retryReference);
    const images = await runImageGeneration(retryReference);
    const editorial = await runEditorialReview(retryReference);
    attempts.push({ recovery, generation, originality, images, editorial });
  }
}

export async function dailyResearchWorkflow() {
  const research = await runDailyResearch();
  const trends = await runTrendAnalysis();
  return { research, trends };
}

export async function dailyPlanWorkflow() {
  return runDailyPlan();
}

export const videoIngestionWorkflow = (reference?: string) => runVideoIngestion(reference);

export const imageIngestionWorkflow = (reference?: string) => runImageIngestion(reference);

export const imageGenerationWorkflow = (reference?: string) => runImageGeneration(reference);

export async function videoProcessingWorkflow(reference?: string) {
  const transcription = await runVideoTranscription(reference);
  const analysis = await runVideoAnalysis(reference);
  const rendering = await runVideoRendering(reference);
  const longForm = await runVideoLongForm(reference);
  return { transcription, analysis, rendering, longForm };
}

export async function contentGenerationWorkflow(reference?: string) {
  const generation = await runContentGeneration(reference);
  const originality = await runOriginality(reference);
  const images = await runImageGeneration(reference);
  return { generation, originality, images };
}

export async function onDemandPostWorkflow(contentId: string) {
  const reference = `content:${contentId}`;
  const generation = await runContentGeneration(reference);
  const originality = await runOriginality(reference);
  const images = await runImageGeneration(reference);
  const editorial = await runEditorialReview(reference);
  const recovery = await recoverRejectedContent(reference);
  return { generation, originality, images, editorial, recovery };
}

export async function dailyMarketingWorkflow() {
  const research = await runDailyResearch();
  const trends = await runTrendAnalysis();
  const plan = await runDailyPlan();
  const generation = [];
  const originality = [];
  const images = [];
  const editorial = [];
  for (const contentId of plan.contentIds) {
    const reference = `content:${contentId}`;
    generation.push(await runContentGeneration(reference));
    originality.push(await runOriginality(reference));
    images.push(await runImageGeneration(reference));
    editorial.push(await runEditorialReview(reference));
    editorial.push(await recoverRejectedContent(reference));
  }
  return { research, trends, plan, generation, originality, images, editorial };
}

export async function campaignActivationWorkflow() {
  const plan = await runDailyPlan();
  const generation = [];
  const originality = [];
  const images = [];
  const editorial = [];
  for (const contentId of plan.contentIds) {
    const reference = `content:${contentId}`;
    generation.push(await runContentGeneration(reference));
    originality.push(await runOriginality(reference));
    images.push(await runImageGeneration(reference));
    editorial.push(await runEditorialReview(reference));
    editorial.push(await recoverRejectedContent(reference));
  }
  return { plan, generation, originality, images, editorial };
}

export async function editorialReviewWorkflow(reference?: string) {
  const editorial = await runEditorialReview(reference);
  const recovery = await recoverRejectedContent(reference);
  return { editorial, recovery };
}

export const postizSubmissionWorkflow = (reference?: string) => runPostizSubmission(reference);

export const metricsSyncWorkflow = () => runMetricsSync();

export const dailyLearningWorkflow = () => runPerformanceLearning();
