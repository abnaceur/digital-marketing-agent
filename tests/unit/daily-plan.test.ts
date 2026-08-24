import { describe, expect, it } from 'vitest';
import {
  buildDailyPlan,
  calendarDateInTimeZone,
  DailyPlanService,
} from '../../packages/strategy/src/daily-plan.js';
import type {
  DailyPlanDraft,
  DailyPlanRepository,
  PlanningCandidate,
} from '../../packages/strategy/src/types.js';
import { featuredCampaignForDate } from '../../packages/strategy/src/repository.js';

function candidate(overrides: Partial<PlanningCandidate>): PlanningCandidate {
  return {
    id: 'candidate',
    sourceType: 'ORIGINAL',
    sourceReference: 'original:candidate',
    coreIdea: 'A concrete builder idea',
    pillar: 'BUILDERS',
    objective: 'EDUCATE',
    score: 80,
    authenticMedia: false,
    ...overrides,
  };
}

describe('daily planning', () => {
  it('rotates five primary campaign days with two supporting campaign days', () => {
    const campaigns = [
      { id: 'primary', priority: 'HIGH' },
      { id: 'supporting', priority: 'MEDIUM' },
    ];
    expect(featuredCampaignForDate(campaigns, new Date('2026-08-24T12:00:00Z'))?.id).toBe(
      'primary',
    );
    expect(featuredCampaignForDate(campaigns, new Date('2026-08-26T12:00:00Z'))?.id).toBe(
      'supporting',
    );
    expect(featuredCampaignForDate(campaigns, new Date('2026-08-30T12:00:00Z'))?.id).toBe(
      'supporting',
    );
  });
  it('prioritizes external research, authentic media, and a builder/campaign slot', () => {
    const draft = buildDailyPlan(new Date('2026-08-14T12:00:00Z'), [
      candidate({
        id: 'campaign',
        sourceType: 'CAMPAIGN',
        sourceReference: 'campaign:1',
        pillar: '1122',
        score: 90,
      }),
      candidate({
        id: 'research',
        sourceType: 'RESEARCH',
        sourceReference: 'trend:1',
        pillar: 'AI_EDUCATION',
        score: 88,
      }),
      candidate({
        id: 'video',
        sourceType: 'VIDEO',
        sourceReference: 'video:1',
        pillar: '1122',
        authenticMedia: true,
        score: 82,
      }),
      candidate({ id: 'extra', score: 99 }),
    ]);
    expect(draft.slots.map((slot) => slot.candidate?.id)).toEqual([
      'research',
      'video',
      'campaign',
    ]);
    expect(draft.planDate.toISOString()).toBe('2026-08-14T00:00:00.000Z');
  });

  it('records quality skips instead of manufacturing filler', () => {
    const draft = buildDailyPlan(new Date('2026-08-14'), [
      candidate({ id: 'research', sourceType: 'RESEARCH', sourceReference: 'trend:1', score: 90 }),
      candidate({
        id: 'video',
        sourceType: 'VIDEO',
        sourceReference: 'video:1',
        authenticMedia: true,
        score: 80,
      }),
      candidate({ id: 'weak', score: 40 }),
    ]);
    expect(draft.slots.filter((slot) => slot.status === 'READY')).toHaveLength(2);
    expect(draft.slots[2]).toMatchObject({
      status: 'SKIPPED',
      skipReason: 'SKIPPED_QUALITY_THRESHOLD',
    });
  });

  it('prefers authentic media that directly matches the selected external trend', () => {
    const draft = buildDailyPlan(new Date('2026-08-14'), [
      candidate({
        id: 'research',
        sourceType: 'RESEARCH',
        sourceReference: 'trend:agents',
        pillar: 'AI_EDUCATION',
        score: 92,
      }),
      candidate({
        id: 'generic-video',
        sourceType: 'VIDEO',
        sourceReference: 'video:generic',
        authenticMedia: true,
        score: 99,
      }),
      candidate({
        id: 'matching-founder-video',
        sourceType: 'VIDEO',
        sourceReference: 'video:agents',
        authenticMedia: true,
        relatedTrendReference: 'trend:agents',
        mediaMatchScore: 78,
        score: 88,
      }),
    ]);
    expect(draft.slots[1]?.candidate?.id).toBe('matching-founder-video');
  });

  it('persists only one plan for a date through the repository contract', async () => {
    let draft: DailyPlanDraft | undefined;
    const repository: DailyPlanRepository = {
      loadCandidates: async () => [candidate({ id: 'one' })],
      createIfAbsent: async (value) => {
        draft = value;
        return { id: 'plan-1', created: true, contentIds: ['content-1'] };
      },
    };
    const result = await new DailyPlanService(repository).run(new Date('2026-08-14T10:00:00Z'));
    expect(result).toMatchObject({ id: 'plan-1', created: true });
    expect(draft?.slots).toHaveLength(1);
  });

  it('uses the active campaign cadence and keeps campaign work in smaller plans', async () => {
    let draft: DailyPlanDraft | undefined;
    const repository: DailyPlanRepository = {
      loadCandidates: async () => [
        candidate({
          id: 'campaign',
          sourceType: 'CAMPAIGN',
          sourceReference: 'campaign:cadence',
          campaignId: 'campaign-id',
          campaignPostsPerDay: 1,
          campaignPostingTimes: ['11:30'],
          score: 90,
        }),
        candidate({
          id: 'research',
          sourceType: 'RESEARCH',
          sourceReference: 'trend:cadence',
          score: 88,
        }),
      ],
      createIfAbsent: async (value) => {
        draft = value;
        return { id: 'plan-cadence', created: true, contentIds: ['campaign-content'] };
      },
    };

    await new DailyPlanService(repository).run(new Date('2026-08-14T10:00:00Z'));
    expect(draft).toMatchObject({ target: 1 });
    expect(draft?.slots).toHaveLength(1);
    expect(draft?.slots[0]?.candidate?.id).toBe('campaign');
  });

  it('uses the configured marketing calendar date near UTC midnight', () => {
    expect(
      calendarDateInTimeZone(new Date('2026-08-14T22:30:00Z'), 'Asia/Dubai').toISOString(),
    ).toBe('2026-08-15T00:00:00.000Z');
  });
});
