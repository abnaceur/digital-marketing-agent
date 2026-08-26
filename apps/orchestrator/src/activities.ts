import {
  ApprovalPolicyError,
  ApprovalService,
  ContentGenerationService,
  CodexContentModel,
  CodexEditorialCriticModel,
  CodexFactCheckModel,
  EditorialReviewService,
  LocalHashEmbeddingProvider,
  loadMarketingContext,
  OriginalityService,
  PrismaContentGenerationRepository,
  PrismaEditorialRepository,
  PrismaOriginalityRepository,
  PrismaApprovalRepository,
} from '@1122/ai';
import {
  MetricsSyncService,
  PerformanceLearningService,
  PrismaMetricsRepository,
  PrismaPerformanceLearningRepository,
} from '@1122/analytics';
import { AgentRunTracker, prisma, PrismaAgentRunRepository } from '@1122/database';
import {
  createPostizClient,
  integrationIdsFromEnv,
  PostizSubmissionService,
  PrismaSubmissionRepository,
} from '@1122/postiz-client';
import {
  DailyResearchService,
  parseResearchSources,
  PrismaResearchRepository,
  PrismaTrendRepository,
  RssResearchProvider,
  TrendAnalysisService,
} from '@1122/research';
import { DailyPlanService, PrismaDailyPlanRepository } from '@1122/strategy';
import { processPendingVideoAnalysis } from '@1122/worker/video-analysis';
import { scanAndIngestImageInbox } from '@1122/worker/image-inbox';
import { processPendingImageGeneration } from '@1122/worker/image-generation';
import { scanAndIngestVideoInbox } from '@1122/worker/video-inbox';
import { processPendingLongForm } from '@1122/worker/video-long-form';
import { processPendingVideoRenders } from '@1122/worker/video-rendering';
import { processPendingTranscriptions } from '@1122/worker/video-transcription';
import type { MarketingActivities } from './workflows.js';

interface Runnable<T> {
  run(): Promise<T>;
}

interface TargetedRunnable<T> {
  run(limit?: number, contentId?: string): Promise<T>;
}

interface ContentTargetRunnable<T> {
  run(contentId?: string): Promise<T>;
}

interface AutomaticSubmissionRunnable {
  run(contentId?: string): Promise<{ approved: number; submitted: number; skipped: number }>;
}

interface AutomaticRegenerationRunnable {
  prepare(
    contentId?: string,
  ): Promise<{ retry: boolean; attempt: number; reason: string; contentId?: string }>;
}

interface ResearchRunResult {
  retrieved: number;
  unique: number;
  created: number;
  updated: number;
  verified: number;
  discovered: number;
  rejected: number;
}

interface TrendRunResult {
  considered: number;
  qualified: number;
  created: number;
  updated: number;
}

interface PlanRunResult {
  id: string;
  created: boolean;
  contentIds: string[];
}

interface ContentGenerationRunResult {
  considered: number;
  generated: number;
  failed: number;
  variantCount: number;
  claimCount: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    cachedInputTokens: number;
  };
  logs?: string[];
}

interface OriginalityRunResult {
  contentId: string;
  score: number;
  rejected: boolean;
}

interface VideoTranscriptionRunResult {
  considered: number;
  completed: number;
  failed: number;
}

interface VideoInboxRunResult {
  observed: number;
  stable: number;
  discovered: number;
  duplicate: number;
  rejected: number;
  existing: number;
}

type ImageInboxRunResult = VideoInboxRunResult;

interface ImageGenerationRunResult {
  considered: number;
  completed: number;
  failed: number;
  blocked: number;
  outputs: number;
}

interface EditorialRunResult {
  considered: number;
  passed: number;
  rejected: number;
  logs?: string[];
}

interface PostizSubmissionRunResult {
  considered: number;
  submitted: number;
  scheduled: number;
  pending: number;
  failed: number;
  skipped: number;
}

interface MetricsSyncRunResult {
  considered: number;
  synchronized: number;
  published: number;
  metricSnapshots: number;
  failed: number;
}

interface PerformanceLearningRunResult {
  samples: number;
  insights: number;
}

interface VideoAnalysisRunResult extends VideoTranscriptionRunResult {
  selectedClips: number;
}

interface VideoRenderingRunResult {
  considered: number;
  rendered: number;
  failed: number;
  blocked: number;
}

export interface MarketingActivityDependencies {
  tracker: AgentRunTracker;
  dailyResearch: Runnable<ResearchRunResult>;
  trendAnalysis: Runnable<TrendRunResult>;
  dailyPlan: Runnable<PlanRunResult>;
  contentGeneration: TargetedRunnable<ContentGenerationRunResult>;
  originality: TargetedRunnable<OriginalityRunResult[]>;
  videoTranscription: Runnable<VideoTranscriptionRunResult>;
  videoIngestion: Runnable<VideoInboxRunResult>;
  imageIngestion: Runnable<ImageInboxRunResult>;
  imageGeneration: ContentTargetRunnable<ImageGenerationRunResult>;
  editorialReview: TargetedRunnable<EditorialRunResult>;
  automaticSubmission?: AutomaticSubmissionRunnable;
  automaticRegeneration?: AutomaticRegenerationRunnable;
  postizSubmission: Runnable<PostizSubmissionRunResult>;
  metricsSync: Runnable<MetricsSyncRunResult>;
  performanceLearning: Runnable<PerformanceLearningRunResult>;
  videoAnalysis: Runnable<VideoAnalysisRunResult>;
  videoRendering: Runnable<VideoRenderingRunResult>;
  videoLongForm: Runnable<VideoRenderingRunResult>;
}

export function createMarketingActivities(
  dependencies: MarketingActivityDependencies,
): MarketingActivities {
  return {
    async runDailyResearch() {
      return dependencies.tracker.run({
        type: 'RESEARCH',
        inputReference: `daily:${new Date().toISOString().slice(0, 10)}`,
        operation: () => dependencies.dailyResearch.run(),
        outputReference: (result) => `research-items:${String(result.unique ?? 0)}`,
        completionMetadata: (result) => ({
          retrieved: result.retrieved,
          unique: result.unique,
          created: result.created,
          updated: result.updated,
          verified: result.verified,
          discovered: result.discovered,
          rejected: result.rejected,
        }),
      });
    },

    async runTrendAnalysis() {
      return dependencies.tracker.run({
        type: 'TREND_ANALYSIS',
        inputReference: `daily:${new Date().toISOString().slice(0, 10)}`,
        operation: () => dependencies.trendAnalysis.run(),
        outputReference: (result) => `trends:${String(result.qualified ?? 0)}`,
        completionMetadata: (result) => ({
          considered: result.considered,
          qualified: result.qualified,
          created: result.created,
          updated: result.updated,
        }),
      });
    },

    async runDailyPlan() {
      return dependencies.tracker.run({
        type: 'STRATEGY',
        inputReference: `daily:${new Date().toISOString().slice(0, 10)}`,
        operation: () => dependencies.dailyPlan.run(),
        outputReference: (result) => `daily-plan:${String(result.id ?? 'unknown')}`,
        completionMetadata: (result) => ({ id: result.id, created: result.created }),
      });
    },

    async runContentGeneration(reference) {
      const contentId = contentIdFromReference(reference);
      return dependencies.tracker.run({
        type: 'COPYWRITING',
        inputReference: reference ?? `daily:${new Date().toISOString().slice(0, 10)}`,
        operation: () => dependencies.contentGeneration.run(contentId ? 1 : undefined, contentId),
        outputReference: (result) => `content:${String(result.generated)}`,
        completionMetadata: (result) => ({
          considered: result.considered,
          generated: result.generated,
          failed: result.failed,
          variantCount: result.variantCount,
          claimCount: result.claimCount,
          usage: result.usage,
          ...(result.logs ? { engine: 'codex-cli', logs: result.logs } : {}),
        }),
      });
    },

    async runOriginality(reference) {
      const contentId = contentIdFromReference(reference);
      return dependencies.tracker.run({
        type: 'EDITORIAL',
        inputReference: reference ?? `daily:${new Date().toISOString().slice(0, 10)}`,
        metadata: { stage: 'ORIGINALITY' },
        operation: () => dependencies.originality.run(contentId ? 1 : undefined, contentId),
        outputReference: (result) => `originality:${String(result.length)}`,
        completionMetadata: (result) => ({
          stage: 'ORIGINALITY',
          considered: result.length,
          rejected: result.filter((item) => item.rejected).length,
        }),
      });
    },

    async runVideoTranscription(reference) {
      return trackVideoStage(dependencies, 'TRANSCRIPTION', reference, () =>
        dependencies.videoTranscription.run(),
      );
    },

    async runVideoIngestion(reference) {
      return trackVideoStage(dependencies, 'INGESTION', reference, () =>
        dependencies.videoIngestion.run(),
      );
    },

    async runImageIngestion(reference) {
      return dependencies.tracker.run({
        type: 'IMAGE_GENERATION',
        inputReference: reference ?? 'image-inbox',
        metadata: { stage: 'INGESTION' },
        operation: () => dependencies.imageIngestion.run(),
        outputReference: (result) => `images:${String(result.discovered)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async runImageGeneration(reference) {
      const contentId = contentIdFromReference(reference);
      return dependencies.tracker.run({
        type: 'IMAGE_GENERATION',
        inputReference: reference ?? 'content-images',
        metadata: { stage: 'GENERATION' },
        operation: () => dependencies.imageGeneration.run(contentId),
        outputReference: (result) => `content-images:${String(result.outputs)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async runEditorialReview(reference) {
      const contentId = contentIdFromReference(reference);
      return dependencies.tracker.run({
        type: 'EDITORIAL',
        inputReference: reference ?? 'pending-review',
        operation: async () => {
          const review = await dependencies.editorialReview.run(
            contentId ? 1 : undefined,
            contentId,
          );
          const automaticSubmission = dependencies.automaticSubmission
            ? await dependencies.automaticSubmission.run(contentId)
            : undefined;
          return automaticSubmission ? { ...review, automaticSubmission } : review;
        },
        outputReference: (result) =>
          `editorial:${String(result.passed)}:${String(result.rejected)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async prepareAutomaticRegeneration(reference) {
      const contentId = contentIdFromReference(reference);
      if (!dependencies.automaticRegeneration) {
        return { retry: false, attempt: 0, reason: 'AUTOMATIC_REGENERATION_NOT_APPLICABLE' };
      }
      return dependencies.automaticRegeneration.prepare(contentId);
    },

    async runPostizSubmission(reference) {
      return dependencies.tracker.run({
        type: 'STRATEGY',
        inputReference: reference ?? 'approved-content',
        metadata: { stage: 'POSTIZ_SUBMISSION' },
        operation: () => dependencies.postizSubmission.run(),
        outputReference: (result) =>
          `postiz:${String(result.submitted)}:${String(result.scheduled)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async runMetricsSync() {
      return dependencies.tracker.run({
        type: 'PERFORMANCE_ANALYSIS',
        inputReference: 'postiz-publications',
        metadata: { stage: 'METRICS_SYNC' },
        operation: () => dependencies.metricsSync.run(),
        outputReference: (result) => `metrics:${String(result.metricSnapshots)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async runPerformanceLearning() {
      return dependencies.tracker.run({
        type: 'PERFORMANCE_ANALYSIS',
        inputReference: 'normalized-metrics:90d',
        metadata: { stage: 'PERFORMANCE_LEARNING' },
        operation: () => dependencies.performanceLearning.run(),
        outputReference: (result) => `insights:${String(result.insights)}`,
        completionMetadata: (result) => ({ ...result }),
      });
    },

    async runVideoAnalysis(reference) {
      return trackVideoStage(dependencies, 'ANALYSIS', reference, () =>
        dependencies.videoAnalysis.run(),
      );
    },

    async runVideoRendering(reference) {
      return trackVideoStage(dependencies, 'RENDERING', reference, () =>
        dependencies.videoRendering.run(),
      );
    },

    async runVideoLongForm(reference) {
      return trackVideoStage(dependencies, 'LONG_FORM', reference, () =>
        dependencies.videoLongForm.run(),
      );
    },
  };
}

const tracker = new AgentRunTracker(new PrismaAgentRunRepository());
const marketingContext = await loadMarketingContext();
const postizClient = createPostizClient();
const postizSubmission = new PostizSubmissionService(
  postizClient,
  new PrismaSubmissionRepository(),
  {
    dryRun: process.env.POSTIZ_SUBMISSION_ENABLED !== 'true',
    integrationIds: integrationIdsFromEnv(),
    packageRoot: process.env.CONTENT_PACKAGE_ROOT ?? './generated/content-packages',
  },
);

export const activities = createMarketingActivities({
  tracker,
  dailyResearch: {
    run: async () => {
      const setting = await prisma.setting.findUnique({ where: { key: 'research_sources' } });
      const sources = Array.isArray(setting?.value)
        ? parseResearchSources(
            JSON.stringify(
              setting.value.flatMap((item): Record<string, unknown>[] => {
                if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
                const source = item as Record<string, unknown>;
                if (source.enabled === false) return [];
                return [
                  {
                    name: source.name,
                    url: source.url,
                    category: source.category,
                    primary: source.primary,
                  },
                ];
              }),
            ),
          )
        : parseResearchSources();
      const providers = sources.length ? [new RssResearchProvider({ sources })] : [];
      return new DailyResearchService(providers, new PrismaResearchRepository()).run();
    },
  },
  trendAnalysis: new TrendAnalysisService(new PrismaTrendRepository()),
  dailyPlan: new DailyPlanService(new PrismaDailyPlanRepository()),
  contentGeneration: new ContentGenerationService(
    new CodexContentModel(),
    new PrismaContentGenerationRepository(),
    marketingContext,
  ),
  originality: new OriginalityService(
    new LocalHashEmbeddingProvider(),
    new PrismaOriginalityRepository(),
  ),
  videoTranscription: { run: () => processPendingTranscriptions() },
  videoIngestion: { run: () => scanAndIngestVideoInbox() },
  imageIngestion: { run: () => scanAndIngestImageInbox() },
  imageGeneration: {
    run: (contentId?: string) =>
      processPendingImageGeneration(contentId ? 1 : undefined, undefined, contentId),
  },
  editorialReview: new EditorialReviewService(
    new CodexFactCheckModel(),
    new CodexEditorialCriticModel(),
    new PrismaEditorialRepository(),
  ),
  automaticSubmission: {
    async run(contentId?: string) {
      const setting = await prisma.setting.findUnique({ where: { key: 'approval_mode' } });
      const configuredMode = setting?.value === 'AUTO_SAFE' ? 'AUTO_SAFE' : 'MANUAL';
      const automationAllowed =
        configuredMode === 'AUTO_SAFE' &&
        process.env.APPROVAL_MODE === 'AUTO_SAFE' &&
        process.env.AUTO_PUBLISH_ENABLED === 'true' &&
        process.env.POSTIZ_SUBMISSION_ENABLED === 'true';
      if (!automationAllowed) return { approved: 0, submitted: 0, skipped: 0 };

      const candidates = await prisma.content.findMany({
        where: { status: 'REVIEW', ...(contentId ? { id: contentId } : {}) },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      const approvals = new ApprovalService(new PrismaApprovalRepository(), 'AUTO_SAFE');
      let approved = 0;
      let submitted = 0;
      let skipped = 0;
      for (const candidate of candidates) {
        try {
          await approvals.approve(candidate.id, 'automatic-approval', false);
          approved += 1;
          const result = await postizSubmission.run(50, candidate.id);
          submitted += result.submitted + result.scheduled;
        } catch (error) {
          if (!(error instanceof ApprovalPolicyError)) throw error;
          skipped += 1;
        }
      }
      return { approved, submitted, skipped };
    },
  },
  automaticRegeneration: {
    async prepare(contentId?: string) {
      const maximumAttempts = Math.max(
        0,
        Math.min(10, Number(process.env.AUTOMATIC_REGENERATION_MAX_ATTEMPTS ?? 3)),
      );
      const candidates = await prisma.content.findMany({
        where: {
          ...(contentId ? { id: contentId } : {}),
          status: { in: ['REJECTED', 'FAILED'] },
          riskLevel: { not: 'HIGH' },
        },
        select: { id: true, status: true },
        orderBy: { updatedAt: 'asc' },
        take: contentId ? 1 : 50,
      });
      let content: (typeof candidates)[number] | undefined;
      let attempt = 0;
      for (const candidate of candidates) {
        const latestRecoveryCycle = await prisma.contentRevision.findFirst({
          where: {
            contentId: candidate.id,
            reason: 'REGENERATION_REQUESTED',
            createdBy: { not: 'automatic-recovery' },
          },
          select: { createdAt: true },
          orderBy: { createdAt: 'desc' },
        });
        const candidateAttempts = await prisma.contentRevision.count({
          where: {
            contentId: candidate.id,
            createdBy: 'automatic-recovery',
            ...(latestRecoveryCycle ? { createdAt: { gt: latestRecoveryCycle.createdAt } } : {}),
          },
        });
        if (candidateAttempts < maximumAttempts) {
          content = candidate;
          attempt = candidateAttempts;
          break;
        }
      }
      if (!content) {
        return { retry: false, attempt: 0, reason: 'CONTENT_PASSED_OR_NOT_RETRYABLE' };
      }
      const approvals = new ApprovalService(new PrismaApprovalRepository(), 'AUTO_SAFE');
      await approvals.regenerate(content.id, 'automatic-recovery');
      return {
        retry: true,
        attempt: attempt + 1,
        reason: `RECOVERING_${content.status}`,
        contentId: content.id,
      };
    },
  },
  postizSubmission,
  metricsSync: new MetricsSyncService(postizClient, new PrismaMetricsRepository()),
  performanceLearning: new PerformanceLearningService(new PrismaPerformanceLearningRepository()),
  videoAnalysis: { run: () => processPendingVideoAnalysis() },
  videoRendering: { run: () => processPendingVideoRenders() },
  videoLongForm: { run: () => processPendingLongForm() },
});

function contentIdFromReference(reference?: string): string | undefined {
  const match =
    /^content:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/iu.exec(
      reference ?? '',
    );
  return match?.[1];
}

function trackVideoStage<T>(
  dependencies: MarketingActivityDependencies,
  stage: string,
  reference: string | undefined,
  operation: () => Promise<T>,
): Promise<T> {
  return dependencies.tracker.run({
    type: 'VIDEO_ANALYSIS',
    inputReference: reference ?? 'pending',
    metadata: { stage },
    operation,
    outputReference: () => `video-stage:${stage.toLowerCase()}`,
    completionMetadata: (result) => ({
      stage,
      result: JSON.parse(JSON.stringify(result)),
    }),
  });
}
