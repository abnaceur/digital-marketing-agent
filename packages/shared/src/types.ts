export const contentPillars = [
  'AI_EDUCATION',
  'BUILDERS',
  'LEARNING',
  '1122',
  'TECHNOLOGY',
  'QUESTIONS',
  'COMMUNITY',
  'BEHIND_THE_SCENES',
] as const;
export type ContentPillar = string;

export const platforms = [
  'INSTAGRAM',
  'FACEBOOK',
  'LINKEDIN',
  'YOUTUBE',
  'X',
  'TIKTOK',
  'THREADS',
] as const;
export type Platform = (typeof platforms)[number];

export const contentStates = [
  'IDEA',
  'RESEARCHING',
  'DRAFT',
  'MEDIA_GENERATING',
  'REVIEW',
  'APPROVED',
  'POSTIZ_PENDING',
  'POSTIZ_SUBMITTED',
  'SCHEDULED',
  'PUBLISHED',
  'REJECTED',
  'FAILED',
  'SKIPPED',
] as const;
export type ContentState = (typeof contentStates)[number];

export type ApprovalMode = 'MANUAL' | 'HYBRID' | 'AUTONOMOUS';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface QualityScores {
  humanVoice: number;
  originality: number;
  brand: number;
  factConfidence: number;
  editorial: number;
}

export interface ContentPackage {
  contentId: string;
  platform: Platform;
  caption: string;
  media: string[];
  scheduledAt: string;
  campaignId?: string;
  metadata: {
    pillar: ContentPillar;
    sourceType: 'RESEARCH' | 'VIDEO' | 'IMAGE' | 'ORIGINAL' | 'EVENT' | 'CAMPAIGN';
    sourceVideoId?: string;
    clipStartMs?: number;
    clipEndMs?: number;
  };
}

export interface TrendSignals {
  relevanceTo1122: number;
  originalityOpportunity: number;
  educationalValue: number;
  freshness: number;
  audienceInterest: number;
  saturation: number;
}

export interface ClipSignals {
  hookStrength: number;
  contextIndependence: number;
  clarity: number;
  educationalValue: number;
  relevanceTo1122: number;
  originality: number;
  audiovisualQuality: number;
}

export interface EditorialSignals {
  meaningfulness: number;
  humanVoice: number;
  originality: number;
  brandAlignment: number;
  factualConfidence: number;
  clarity: number;
  platformFit: number;
}

export interface UtmInput {
  url: string;
  source: string;
  campaign: string;
  contentId: string;
  medium?: string;
}
