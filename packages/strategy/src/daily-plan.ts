import type {
  DailyPlanDraft,
  DailyPlanRepository,
  PlannedSlot,
  PlanningCandidate,
} from './types.js';

export const defaultPlanPurposes = [
  'External AI, education, or technology development',
  'Authentic 1122 material',
  'Builder insight, question, program, or campaign',
] as const;

export class DailyPlanService {
  constructor(
    private readonly repository: DailyPlanRepository,
    private readonly minimumScore = 65,
    private readonly target = configuredDailyTarget(),
    private readonly timezone = process.env.MARKETING_TIMEZONE ?? 'Asia/Dubai',
  ) {}

  async run(planDate = new Date()) {
    const normalizedDate = calendarDateInTimeZone(planDate, this.timezone);
    const candidates = await this.repository.loadCandidates(normalizedDate);
    const campaignTarget = candidates
      .filter(
        (candidate) =>
          candidate.sourceType === 'CAMPAIGN' && Number.isInteger(candidate.campaignPostsPerDay),
      )
      .sort((left, right) => right.score - left.score)[0]?.campaignPostsPerDay;
    const target = campaignTarget ? Math.max(1, Math.min(8, campaignTarget)) : this.target;
    const draft = buildDailyPlan(normalizedDate, candidates, this.minimumScore, target);
    const stored = await this.repository.createIfAbsent(draft);
    return { ...stored, draft };
  }
}

function configuredDailyTarget(): number {
  const value = Number(process.env.MARKETING_DAILY_CONTENT_TARGET ?? 1);
  return Number.isInteger(value) ? Math.max(1, Math.min(8, value)) : 1;
}

export function buildDailyPlan(
  planDate: Date,
  candidates: PlanningCandidate[],
  minimumScore = 65,
  target = 3,
): DailyPlanDraft {
  const eligible = candidates
    .filter((candidate) => candidate.score >= minimumScore)
    .sort((left, right) => right.score - left.score);
  const selected = new Set<string>();
  const slots: PlannedSlot[] = [];

  const external = takeFirst(
    eligible,
    selected,
    (candidate) => candidate.sourceType === 'RESEARCH',
  );
  slots.push(slotFor(1, defaultPlanPurposes[0], external));

  const authentic =
    takeFirst(
      eligible,
      selected,
      (candidate) =>
        candidate.authenticMedia &&
        candidate.sourceType !== 'RESEARCH' &&
        candidate.relatedTrendReference === external?.sourceReference,
    ) ??
    takeFirst(
      eligible,
      selected,
      (candidate) => candidate.authenticMedia && candidate.sourceType !== 'RESEARCH',
    );
  slots.push(slotFor(2, defaultPlanPurposes[1], authentic));

  const campaign = takeFirst(
    eligible,
    selected,
    (candidate) => candidate.sourceType === 'CAMPAIGN',
  );
  const third =
    campaign ??
    takeFirst(
      eligible,
      selected,
      (candidate) =>
        candidate.pillar === 'BUILDERS' ||
        candidate.pillar === 'QUESTIONS' ||
        candidate.pillar === '1122',
    );
  slots.push(slotFor(3, defaultPlanPurposes[2], third));

  if (campaign && target < 3) {
    const retained =
      target === 1
        ? [slotFor(1, defaultPlanPurposes[2], campaign)]
        : [slots[0]!, slotFor(2, defaultPlanPurposes[2], campaign)];
    for (const slot of slots) {
      if (slot.candidate && !retained.some((item) => item.candidate?.id === slot.candidate?.id)) {
        selected.delete(slot.candidate.id);
      }
    }
    slots.splice(0, slots.length, ...retained);
  }

  for (const slot of slots) {
    if (slot.status === 'READY') continue;
    const fallback = takeFirst(
      eligible,
      selected,
      (candidate) => !slots.some((item) => item.candidate?.pillar === candidate.pillar),
    );
    if (fallback) {
      slot.status = 'READY';
      slot.candidate = fallback;
      delete slot.skipReason;
    }
  }

  while (slots.length < target) {
    const fallback = takeFirst(eligible, selected, () => true);
    slots.push(
      slotFor(slots.length + 1, `Additional quality candidate ${slots.length + 1}`, fallback),
    );
  }

  return { planDate: startOfUtcDay(planDate), target, slots: slots.slice(0, target) };
}

function takeFirst(
  candidates: PlanningCandidate[],
  selected: Set<string>,
  predicate: (candidate: PlanningCandidate) => boolean,
): PlanningCandidate | undefined {
  const candidate = candidates.find((item) => !selected.has(item.id) && predicate(item));
  if (candidate) selected.add(candidate.id);
  return candidate;
}

function slotFor(position: number, purpose: string, candidate?: PlanningCandidate): PlannedSlot {
  if (candidate) return { position, purpose, status: 'READY', candidate };
  return { position, purpose, status: 'SKIPPED', skipReason: 'SKIPPED_QUALITY_THRESHOLD' };
}

function startOfUtcDay(date: Date): Date {
  const result = new Date(date);
  result.setUTCHours(0, 0, 0, 0);
  return result;
}

export function calendarDateInTimeZone(date: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}
