import { describe, expect, it } from 'vitest';
import {
  ApprovalService,
  ContentGenerationService,
  EditorialReviewService,
  type ApprovalCandidate,
  type ApprovalRepository,
  type ContentDraftRecord,
  type ContentGenerationRepository,
  type EditorialAssessment,
  type EditorialRepository,
  type GeneratedContent,
} from '../../packages/ai/src/index.js';
import { DryRunPostizClient } from '../../packages/postiz-client/src/dry-run-client.js';
import {
  PostizSubmissionService,
  type PublicationReservation,
  type SubmissionRepository,
  type SubmissionVariant,
} from '../../packages/postiz-client/src/submission.js';
import { DailyResearchService } from '../../packages/research/src/daily-research.js';
import {
  TrendAnalysisService,
  type RankedTrend,
  type TrendResearchItem,
  type TrendRepository,
} from '../../packages/research/src/trend-analysis.js';
import type {
  ResearchRepository,
  VerifiedResearchItem,
} from '../../packages/research/src/types.js';
import { DailyPlanService } from '../../packages/strategy/src/daily-plan.js';
import type {
  DailyPlanDraft,
  DailyPlanRepository,
  PlanningCandidate,
} from '../../packages/strategy/src/types.js';

const now = new Date('2026-08-14T06:00:00.000Z');
const sourceId = '11111111-1111-4111-8111-111111111111';
const claimId = '22222222-2222-4222-8222-222222222222';

class AcceptanceState
  implements
    ResearchRepository,
    DailyPlanRepository,
    ContentGenerationRepository,
    ApprovalRepository,
    SubmissionRepository
{
  research: Array<TrendResearchItem & { url: string; status: string }> = [];
  trends: RankedTrend[] = [];
  plan?: DailyPlanDraft;
  generated?: GeneratedContent;
  assessment?: EditorialAssessment;
  approval?: ApprovalCandidate;
  approved = false;
  postizPostId?: string;
  readonly publication: PublicationReservation = {
    id: 'publication-1',
    status: 'PENDING',
    uploads: [],
  };

  async upsert(item: VerifiedResearchItem) {
    const id = this.research.length === 0 ? sourceId : `research-${this.research.length + 1}`;
    this.research.push({ ...item, id });
    return { id, created: true };
  }

  async listVerifiedSince(since: Date) {
    return this.research.filter(
      (item) => item.status === 'VERIFIED' && item.retrievedAt.getTime() >= since.getTime(),
    );
  }

  async upsertTrend(trend: RankedTrend) {
    this.trends.push(trend);
    return { id: `trend-${this.trends.length}`, created: true };
  }

  // TypeScript cannot overload the two repository contracts with identical method names,
  // so the trend adapter below delegates to this explicitly named method.
  async loadCandidates(): Promise<PlanningCandidate[]> {
    const trend = this.trends[0]!;
    return [
      {
        id: 'research-candidate',
        sourceType: 'RESEARCH',
        sourceReference: 'trend-1',
        coreIdea: `${trend.angle} ${trend.summary}`,
        pillar: 'AI_EDUCATION',
        objective: 'EDUCATE',
        score: trend.totalScore,
        authenticMedia: false,
      },
      {
        id: 'founder-video',
        sourceType: 'VIDEO',
        sourceReference: 'video-founder-agents',
        coreIdea: 'A founder explains what AI-assisted programming should demand from a learner.',
        pillar: '1122',
        objective: 'EDUCATE',
        score: 88,
        authenticMedia: true,
        relatedTrendReference: 'trend-1',
        mediaMatchScore: 91,
      },
      {
        id: 'builder-question',
        sourceType: 'ORIGINAL',
        sourceReference: 'original-builder-question',
        coreIdea: 'What evidence shows that a learner can debug an unfamiliar system?',
        pillar: 'BUILDERS',
        objective: 'ENGAGE',
        score: 82,
        authenticMedia: false,
      },
    ];
  }

  async createIfAbsent(plan: DailyPlanDraft) {
    this.plan ??= plan;
    return { id: 'plan-1', created: true };
  }

  async loadDrafts(): Promise<ContentDraftRecord[]> {
    const candidate = this.plan?.slots[0]?.candidate;
    if (!candidate || this.generated) return [];
    return [
      {
        id: 'content-1',
        coreIdea: candidate.coreIdea,
        pillar: candidate.pillar,
        objective: candidate.objective,
        sourceType: candidate.sourceType,
        targetPlatforms: ['INSTAGRAM', 'LINKEDIN', 'X'],
        sourceReference: candidate.sourceReference,
        sources: [
          {
            id: sourceId,
            title: this.research[0]!.title,
            url: this.research[0]!.url,
            summary: this.research[0]!.summary,
          },
        ],
        recentCaptions: [],
        suggestedScheduledAt: new Date('2026-08-15T09:00:00.000Z'),
      },
    ];
  }

  async storeGeneration(_draft: ContentDraftRecord, generated: GeneratedContent) {
    this.generated = generated;
    return {
      contentId: 'content-1',
      variantCount: generated.variants.length,
      claimCount: generated.claims.length,
    };
  }

  async markFailed(_contentId: string, error: string) {
    throw new Error(`Acceptance generation failed: ${error}`);
  }

  async loadEditorialCandidates() {
    const generated = this.generated!;
    return [
      {
        id: 'content-1',
        title: generated.title,
        coreIdea: generated.coreMessage,
        originalityScore: 94,
        brandScore: 100,
        variants: generated.variants,
        claims: [
          {
            id: claimId,
            claim: generated.claims[0]!.claim,
            confidence: generated.claims[0]!.confidence,
            sources: [
              {
                id: sourceId,
                title: this.research[0]!.title,
                url: this.research[0]!.url,
                summary: this.research[0]!.summary,
                status: 'VERIFIED',
              },
            ],
          },
        ],
      },
    ];
  }

  async storeReview(input: EditorialAssessment) {
    this.assessment = input;
    this.approval = {
      id: 'content-1',
      status: 'REVIEW',
      riskLevel: input.riskLevel,
      scores: {
        humanVoice: input.humanVoiceScore,
        originality: input.candidate.originalityScore,
        brand: input.brandScore,
        factConfidence: input.factConfidence,
        editorial: input.editorialScore,
      },
      latestReviewDecision: input.decision,
    };
  }

  async getCandidate() {
    return this.approval ?? null;
  }

  async markApproved() {
    this.approved = true;
    if (this.approval) this.approval.status = 'APPROVED';
    return { status: 'APPROVED' };
  }

  async reject() {
    return { status: 'REJECTED' };
  }

  async edit() {
    return { status: 'DRAFT' };
  }

  async queueRegeneration() {
    return { status: 'IDEA' };
  }

  async loadVariants(): Promise<SubmissionVariant[]> {
    if (!this.approved || this.publication.status !== 'PENDING') return [];
    const linkedin = this.generated!.variants.find((variant) => variant.platform === 'LINKEDIN')!;
    return [
      {
        contentId: 'content-1',
        variantId: 'linkedin-variant-1',
        platform: 'LINKEDIN',
        format: linkedin.format,
        sourceType: 'RESEARCH',
        title: linkedin.title,
        caption: linkedin.caption,
        description: linkedin.description,
        hashtags: linkedin.hashtags,
        scheduledAt: new Date('2026-08-15T09:00:00.000Z'),
        media: [],
      },
    ];
  }

  async reserve() {
    return structuredClone(this.publication);
  }

  async recordUpload() {}

  async recordSubmitted(_publicationId: string, post: { id: string }) {
    this.publication.status = 'SCHEDULED';
    this.postizPostId = post.id;
  }

  async recordFailure(_publicationId: string, message: string) {
    throw new Error(`Unexpected Postiz failure: ${message}`);
  }

  async refreshContentStatus() {}
}

describe('research content acceptance flow', () => {
  it('persists a Postiz ID after verified research, planning, generation, review, and approval', async () => {
    const state = new AcceptanceState();
    const research = new DailyResearchService(
      [
        {
          retrieve: async () => [
            {
              title: 'AI agents change software engineering assessment',
              url: 'https://university.example/research/agent-assessment',
              summary:
                'A university study examines how learners explain, test, and debug agent-generated code.',
              category: 'AI_EDUCATION',
              publishedAt: now,
              sourceName: 'Example University',
              isPrimarySource: true,
            },
          ],
        },
      ],
      state,
    );
    expect(await research.run(now)).toMatchObject({ verified: 1, created: 1 });

    const trendRepository: TrendRepository = {
      listVerifiedSince: (since) => state.listVerifiedSince(since),
      upsert: (trend) => state.upsertTrend(trend),
    };
    expect(await new TrendAnalysisService(trendRepository).run(now)).toMatchObject({
      qualified: 1,
    });

    const planning = await new DailyPlanService(state, 65, 3).run(now);
    expect(planning.draft.slots.map((slot) => slot.candidate?.id)).toEqual([
      'research-candidate',
      'founder-video',
      'builder-question',
    ]);

    const generated: GeneratedContent = {
      title: 'What should a software project prove when an agent writes code?',
      coreMessage:
        'The useful evidence is the builder’s judgment: choices, tests, debugging, and a clear explanation of the result.',
      visualBrief:
        'A real project review showing code, test output, notes, and one focused question.',
      variants: [
        {
          platform: 'INSTAGRAM',
          format: 'IMAGE',
          title: 'What should the project prove?',
          caption:
            'Generated code can hide weak judgment. Ask learners to show the choices, tests, and debugging that shaped the result.',
          description: '',
          hashtags: ['#AIEducation'],
          callToAction: 'What evidence would you ask for?',
        },
        {
          platform: 'LINKEDIN',
          format: 'TEXT',
          title: 'Assessment after code generation',
          caption:
            'When an agent can produce code, a project review should examine judgment: why this approach, what failed, and how the learner verified the result.',
          description: '',
          hashtags: ['#BuilderEducation'],
          callToAction: 'Share what you would evaluate.',
        },
        {
          platform: 'X',
          format: 'TEXT',
          title: 'Evidence of judgment',
          caption:
            'Agent-written code makes the explanation more valuable: choices, tests, failures, and what the builder changed next.',
          description: '',
          hashtags: [],
          callToAction: 'What would you assess?',
        },
      ],
      claims: [
        {
          claim: 'The study examines how learners explain, test, and debug agent-generated code.',
          sourceIds: [sourceId],
          confidence: 99,
        },
      ],
    };
    const generation = new ContentGenerationService(
      {
        generate: async () => ({
          content: generated,
          model: 'acceptance-model',
          responseId: 'acceptance-response',
          usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30, cachedInputTokens: 0 },
        }),
      },
      state,
      '1122 is an AI-era builder academy.',
    );
    expect(await generation.run()).toMatchObject({ generated: 1, variantCount: 3, claimCount: 1 });

    const editorialRepository: EditorialRepository = {
      loadCandidates: () => state.loadEditorialCandidates(),
      storeReview: (assessment) => state.storeReview(assessment),
    };
    const review = new EditorialReviewService(
      {
        check: async () => ({
          assessments: [
            {
              claimId,
              supported: true,
              confidence: 99,
              rationale: 'The verified primary source summary supports the registered claim.',
            },
          ],
          unprovenClaims: [],
        }),
      },
      {
        critique: async () => ({
          meaningfulness: 98,
          brandAlignment: 100,
          clarity: 97,
          platformFit: 96,
          containsActualIdea: true,
          soundsLike1122: true,
          firstSentenceInteresting: true,
          technicallyRespectable: true,
          feedbackReasons: [],
        }),
      },
      editorialRepository,
    );
    expect(await review.run()).toEqual({ considered: 1, passed: 1, rejected: 0 });
    await expect(
      new ApprovalService(state, 'MANUAL').approve('content-1', 'reviewer', true),
    ).resolves.toMatchObject({ status: 'APPROVED' });

    const postiz = new DryRunPostizClient([
      { id: 'linkedin-1', identifier: 'linkedin', name: '1122', disabled: false },
    ]);
    await expect(new PostizSubmissionService(postiz, state).run()).resolves.toMatchObject({
      scheduled: 1,
      failed: 0,
    });
    expect(state.postizPostId).toMatch(/^dry-post-/);
    expect(state.publication.status).toBe('SCHEDULED');
  });
});
