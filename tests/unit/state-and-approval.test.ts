import { describe, expect, it } from 'vitest';
import { evaluateApproval, isHighRiskTopic } from '../../packages/shared/src/approval.js';
import { assertTransition, canTransition } from '../../packages/shared/src/state-machine.js';

const passing = { humanVoice: 95, originality: 90, brand: 100, factConfidence: 100, editorial: 95 };

describe('content state and approval', () => {
  it('allows valid transitions and blocks skipped content', () => {
    expect(canTransition('REVIEW', 'APPROVED')).toBe(true);
    expect(() => assertTransition('SKIPPED', 'DRAFT')).toThrow(/Invalid/);
  });

  it('requires recorded human approval in manual mode', () => {
    expect(evaluateApproval('MANUAL', 'LOW', passing).allowed).toBe(false);
    expect(evaluateApproval('MANUAL', 'LOW', passing, true).allowed).toBe(true);
  });

  it('automatically approves only low-risk content in AUTO_SAFE mode', () => {
    expect(evaluateApproval('AUTO_SAFE', 'LOW', passing).allowed).toBe(true);
    expect(evaluateApproval('AUTO_SAFE', 'MEDIUM', passing)).toMatchObject({
      allowed: false,
      requiresHuman: true,
    });
    expect(evaluateApproval('AUTO_SAFE', 'MEDIUM', passing, true).allowed).toBe(true);
    expect(evaluateApproval('AUTO_SAFE', 'HIGH', passing).allowed).toBe(false);
  });

  it('always treats sensitive categories as high risk', () => {
    expect(isHighRiskTopic('A legal advice post about a competitor')).toBe(true);
    expect(isHighRiskTopic('Applications open on September 1')).toBe(true);
    expect(isHighRiskTopic('Scholarship eligibility details')).toBe(true);
    expect(isHighRiskTopic('The application URL will be shared here')).toBe(true);
    expect(isHighRiskTopic('A private applicant story')).toBe(true);
    expect(isHighRiskTopic('Our learner outcomes')).toBe(true);
  });
});
