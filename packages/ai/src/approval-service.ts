import type { ContentState, QualityScores, RiskLevel } from '@1122/shared';
import { evaluateApproval } from '@1122/shared';

export const editorialFeedbackReasons = [
  'TOO_GENERIC',
  'TOO_AI',
  'TOO_CORPORATE',
  'TOO_LONG',
  'WEAK_HOOK',
  'WRONG_1122_VOICE',
  'FACTUAL_PROBLEM',
  'REPETITIVE',
  'WRONG_VISUAL',
  'WRONG_ANGLE',
  'EXCELLENT',
] as const;

export type EditorialFeedbackReason = (typeof editorialFeedbackReasons)[number];

export interface ApprovalCandidate {
  id: string;
  status: ContentState;
  riskLevel: RiskLevel;
  scores: Partial<QualityScores>;
  latestReviewDecision?: string;
  hasPublications?: boolean;
}

export interface ContentEdit {
  coreIdea?: string;
  variants?: Array<{
    id: string;
    title?: string | null;
    caption?: string | null;
    description?: string | null;
    hashtags?: string[];
    callToAction?: string | null;
  }>;
}

export interface ApprovalRepository {
  getCandidate(contentId: string): Promise<ApprovalCandidate | null>;
  markApproved(contentId: string, actor: string): Promise<unknown>;
  reject(
    contentId: string,
    actor: string,
    reason: EditorialFeedbackReason,
    note?: string,
  ): Promise<unknown>;
  edit(contentId: string, actor: string, edit: ContentEdit): Promise<unknown>;
  queueRegeneration(contentId: string, actor: string): Promise<unknown>;
}

export class ApprovalPolicyError extends Error {
  constructor(
    public readonly code: 'NOT_FOUND' | 'INVALID_STATE' | 'QUALITY_GATE_FAILED' | 'INVALID_EDIT',
    message: string,
    public readonly reasons: string[] = [],
  ) {
    super(message);
  }
}

function completeScores(scores: Partial<QualityScores>): QualityScores | null {
  const values = {
    humanVoice: scores.humanVoice,
    originality: scores.originality,
    brand: scores.brand,
    factConfidence: scores.factConfidence,
    editorial: scores.editorial,
  };
  return Object.values(values).every((value) => typeof value === 'number')
    ? (values as QualityScores)
    : null;
}

export class ApprovalService {
  constructor(
    private readonly repository: ApprovalRepository,
    private readonly mode: 'MANUAL' | 'HYBRID' | 'AUTONOMOUS',
  ) {}

  async approve(contentId: string, actor: string, humanApproved = true): Promise<unknown> {
    const candidate = await this.requireCandidate(contentId);
    if (candidate.status !== 'REVIEW') {
      throw new ApprovalPolicyError('INVALID_STATE', 'Content must be in REVIEW');
    }
    if (candidate.latestReviewDecision !== 'PASS') {
      throw new ApprovalPolicyError(
        'QUALITY_GATE_FAILED',
        'The latest independent editorial review did not pass',
        ['EDITORIAL_REVIEW_NOT_PASSED'],
      );
    }
    const scores = completeScores(candidate.scores);
    if (!scores) {
      throw new ApprovalPolicyError(
        'QUALITY_GATE_FAILED',
        'All quality scores are required before approval',
        ['QUALITY_SCORES_INCOMPLETE'],
      );
    }
    const decision = evaluateApproval(this.mode, candidate.riskLevel, scores, humanApproved);
    if (!decision.allowed) {
      throw new ApprovalPolicyError(
        'QUALITY_GATE_FAILED',
        'Content did not pass the approval policy',
        decision.reasons,
      );
    }
    return this.repository.markApproved(contentId, actor);
  }

  async reject(
    contentId: string,
    actor: string,
    reason: EditorialFeedbackReason,
    note?: string,
  ): Promise<unknown> {
    const candidate = await this.requireCandidate(contentId);
    if (candidate.status !== 'REVIEW' && candidate.status !== 'APPROVED') {
      throw new ApprovalPolicyError(
        'INVALID_STATE',
        'Only REVIEW or APPROVED content can be rejected',
      );
    }
    return this.repository.reject(contentId, actor, reason, note);
  }

  async edit(contentId: string, actor: string, edit: ContentEdit): Promise<unknown> {
    const candidate = await this.requireCandidate(contentId);
    if (!['REVIEW', 'REJECTED'].includes(candidate.status)) {
      throw new ApprovalPolicyError(
        'INVALID_STATE',
        'Only REVIEW or REJECTED content can be edited',
      );
    }
    if (!edit.coreIdea && (!edit.variants || edit.variants.length === 0)) {
      throw new ApprovalPolicyError('INVALID_EDIT', 'At least one content field must be changed');
    }
    return this.repository.edit(contentId, actor, edit);
  }

  async regenerate(contentId: string, actor: string): Promise<unknown> {
    const candidate = await this.requireCandidate(contentId);
    if (!['REVIEW', 'REJECTED', 'FAILED'].includes(candidate.status)) {
      throw new ApprovalPolicyError(
        'INVALID_STATE',
        'Only REVIEW, REJECTED, or FAILED content can be regenerated',
      );
    }
    if (candidate.hasPublications) {
      throw new ApprovalPolicyError(
        'INVALID_STATE',
        'Published or submitted content cannot be regenerated in place',
      );
    }
    return this.repository.queueRegeneration(contentId, actor);
  }

  private async requireCandidate(contentId: string): Promise<ApprovalCandidate> {
    const candidate = await this.repository.getCandidate(contentId);
    if (!candidate) throw new ApprovalPolicyError('NOT_FOUND', 'Content was not found');
    return candidate;
  }
}
