import { describe, expect, it } from 'vitest';
import {
  ApprovalPolicyError,
  ApprovalService,
  type ApprovalCandidate,
  type ApprovalRepository,
  type ContentEdit,
  type EditorialFeedbackReason,
} from '../../packages/ai/src/approval-service.js';

class MemoryApprovalRepository implements ApprovalRepository {
  public approved = 0;
  public rejected: EditorialFeedbackReason[] = [];
  public edits: ContentEdit[] = [];
  public regenerations = 0;

  constructor(public candidate: ApprovalCandidate | null) {}

  async getCandidate() {
    return this.candidate;
  }

  async markApproved() {
    this.approved += 1;
    return { status: 'APPROVED' };
  }

  async reject(_contentId: string, _actor: string, reason: EditorialFeedbackReason) {
    this.rejected.push(reason);
    return { status: 'REJECTED' };
  }

  async edit(_contentId: string, _actor: string, edit: ContentEdit) {
    this.edits.push(edit);
    return { status: 'DRAFT' };
  }

  async queueRegeneration() {
    this.regenerations += 1;
    return { status: 'IDEA' };
  }
}

const passing: ApprovalCandidate = {
  id: 'content-1',
  status: 'REVIEW',
  riskLevel: 'LOW',
  scores: {
    humanVoice: 95,
    originality: 90,
    brand: 100,
    factConfidence: 100,
    editorial: 95,
  },
  latestReviewDecision: 'PASS',
};

describe('approval service', () => {
  it('approves independently reviewed content in manual mode only with a human action', async () => {
    const repository = new MemoryApprovalRepository(passing);
    const service = new ApprovalService(repository, 'MANUAL');

    await expect(service.approve('content-1', 'admin', false)).rejects.toMatchObject({
      code: 'QUALITY_GATE_FAILED',
      reasons: ['HUMAN_APPROVAL_REQUIRED'],
    });
    await expect(service.approve('content-1', 'admin', true)).resolves.toEqual({
      status: 'APPROVED',
    });
    expect(repository.approved).toBe(1);
  });

  it('never automatically approves high-risk content', async () => {
    const repository = new MemoryApprovalRepository({ ...passing, riskLevel: 'HIGH' });
    const service = new ApprovalService(repository, 'AUTO_SAFE');

    await expect(service.approve('content-1', 'agent', false)).rejects.toMatchObject({
      reasons: ['HUMAN_APPROVAL_REQUIRED'],
    });
    expect(repository.approved).toBe(0);
  });

  it('blocks missing scores and failed independent reviews', async () => {
    const repository = new MemoryApprovalRepository({
      ...passing,
      latestReviewDecision: 'REJECT',
    });
    const service = new ApprovalService(repository, 'MANUAL');
    await expect(service.approve('content-1', 'admin')).rejects.toBeInstanceOf(ApprovalPolicyError);

    repository.candidate = { ...passing, scores: { editorial: 95 } };
    await expect(service.approve('content-1', 'admin')).rejects.toMatchObject({
      reasons: ['QUALITY_SCORES_INCOMPLETE'],
    });
  });

  it('records structured rejection and returns regeneration to the idea pipeline', async () => {
    const repository = new MemoryApprovalRepository(passing);
    const service = new ApprovalService(repository, 'MANUAL');

    await expect(service.reject('content-1', 'admin', 'TOO_GENERIC')).resolves.toEqual({
      status: 'REJECTED',
    });
    await expect(
      service.edit('content-1', 'admin', { coreIdea: 'A more specific idea' }),
    ).resolves.toEqual({ status: 'DRAFT' });
    await expect(service.regenerate('content-1', 'admin')).resolves.toEqual({ status: 'IDEA' });
    expect(repository.rejected).toEqual(['TOO_GENERIC']);
    expect(repository.edits).toHaveLength(1);
    expect(repository.regenerations).toBe(1);
  });

  it('does not regenerate content that already has a publication record', async () => {
    const repository = new MemoryApprovalRepository({
      ...passing,
      status: 'REJECTED',
      hasPublications: true,
    });
    const service = new ApprovalService(repository, 'MANUAL');

    await expect(service.regenerate('content-1', 'admin')).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(repository.regenerations).toBe(0);
  });

  it('allows failed unpublished content to re-enter the generation pipeline', async () => {
    const repository = new MemoryApprovalRepository({ ...passing, status: 'FAILED' });
    const service = new ApprovalService(repository, 'AUTO_SAFE');

    await expect(service.regenerate('content-1', 'automatic-recovery')).resolves.toEqual({
      status: 'IDEA',
    });
    expect(repository.regenerations).toBe(1);
  });
});
