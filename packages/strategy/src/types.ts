import type { ContentPillar } from '@1122/shared';

export interface PlanningCandidate {
  id: string;
  sourceType: 'RESEARCH' | 'VIDEO' | 'IMAGE' | 'ORIGINAL' | 'EVENT' | 'CAMPAIGN';
  sourceReference: string;
  coreIdea: string;
  pillar: ContentPillar;
  objective: string;
  score: number;
  authenticMedia: boolean;
  campaignId?: string;
  campaignPostsPerDay?: number;
  campaignPostingTimes?: string[];
  relatedTrendReference?: string;
  mediaMatchScore?: number;
}

export interface PlannedSlot {
  position: number;
  purpose: string;
  status: 'READY' | 'SKIPPED';
  candidate?: PlanningCandidate;
  skipReason?: 'SKIPPED_QUALITY_THRESHOLD';
}

export interface DailyPlanDraft {
  planDate: Date;
  target: number;
  slots: PlannedSlot[];
}

export interface DailyPlanRepository {
  loadCandidates(planDate: Date): Promise<PlanningCandidate[]>;
  createIfAbsent(
    draft: DailyPlanDraft,
  ): Promise<{ id: string; created: boolean; contentIds: string[] }>;
}
