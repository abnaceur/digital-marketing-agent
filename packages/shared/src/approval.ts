import type { ApprovalMode, QualityScores, RiskLevel } from './types.js';

export interface ApprovalDecision {
  allowed: boolean;
  requiresHuman: boolean;
  reasons: string[];
}

export function evaluateApproval(
  mode: ApprovalMode,
  risk: RiskLevel,
  scores: QualityScores,
  humanApproved = false,
): ApprovalDecision {
  const reasons: string[] = [];

  if (scores.humanVoice < 85) reasons.push('HUMAN_VOICE_BELOW_85');
  if (scores.originality < 75) reasons.push('ORIGINALITY_BELOW_75');
  if (scores.editorial < 85) reasons.push('EDITORIAL_BELOW_85');
  if (scores.factConfidence < 95) reasons.push('FACT_CONFIDENCE_BELOW_95');
  if (scores.brand < 95) reasons.push('BRAND_BELOW_95');

  const requiresHuman = mode === 'MANUAL' || risk !== 'LOW';
  if (requiresHuman && !humanApproved) reasons.push('HUMAN_APPROVAL_REQUIRED');

  return { allowed: reasons.length === 0, requiresHuman, reasons };
}

export function isHighRiskTopic(text: string): boolean {
  const normalized = text.toLowerCase();
  return [
    'politic',
    'legal advice',
    'lawsuit',
    'competitor',
    'allegation',
    'breaking news',
    'official announcement',
    'election',
    'government policy',
    'sensitive event',
    'controversial claim',
    'application date',
    'application deadline',
    'application url',
    'applications open',
    'applications close',
    'enrollment date',
    'sahara date',
    'selection criteria',
    'acceptance number',
    'acceptance rate',
    'scholarship',
    'pricing',
    'tuition',
    'employment',
    'learner outcome',
    'job placement',
    'eligibility',
    'testimonial',
    'partnership',
    'private applicant',
    'applicant story',
  ].some((term) => normalized.includes(term));
}

export function classifyRisk(text: string): RiskLevel {
  if (isHighRiskTopic(text) || /\b\d+(?:\.\d+)?\s*%/u.test(text)) return 'HIGH';
  if (/\b(?:guarantee|always|never|best|leading|first)\b/iu.test(text)) return 'MEDIUM';
  return 'LOW';
}
