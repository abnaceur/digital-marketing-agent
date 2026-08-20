export const campaignPriorities = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const campaignStatuses = ['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'] as const;
export const defaultCampaignPostingTimes = ['09:00', '13:00', '18:00'] as const;

export type CampaignPriority = (typeof campaignPriorities)[number];
export type CampaignStatus = (typeof campaignStatuses)[number];

export interface CampaignValues {
  name: string;
  objective: string;
  priority: CampaignPriority;
  startsAt: Date;
  endsAt: Date;
  audience: string[];
  callToAction: string;
  postsPerDay: number;
  postingTimes: string[];
  status: CampaignStatus;
}

export class CampaignValidationError extends Error {}

export function validateCampaignValues(
  input: Record<string, unknown>,
  current?: CampaignValues,
): CampaignValues {
  const name = requiredText('Campaign name', input.name, current?.name, 2, 120);
  const objective = requiredText(
    'Campaign objective',
    input.objective,
    current?.objective,
    10,
    1_000,
  );
  const callToAction = requiredText(
    'Call to action',
    input.callToAction,
    current?.callToAction,
    2,
    300,
  );
  const priority = enumValue(
    'Campaign priority',
    input.priority,
    current?.priority,
    campaignPriorities,
    'HIGH',
  );
  const status = enumValue(
    'Campaign status',
    input.status,
    current?.status,
    campaignStatuses,
    'DRAFT',
  );
  const startsAt = dateValue('Campaign start', input.startsAt, current?.startsAt);
  const endsAt = dateValue('Campaign end', input.endsAt, current?.endsAt);
  if (endsAt <= startsAt) {
    throw new CampaignValidationError('Campaign end must be after its start');
  }
  const audience = audienceValue(input.audience, current?.audience);
  const postsPerDay = postCountValue(input.postsPerDay, current?.postsPerDay);
  const postingTimes = postingTimesValue(input.postingTimes, current?.postingTimes, postsPerDay);
  return {
    name,
    objective,
    priority,
    startsAt,
    endsAt,
    audience,
    callToAction,
    postsPerDay,
    postingTimes,
    status,
  };
}

function requiredText(
  label: string,
  value: unknown,
  fallback: string | undefined,
  minimum: number,
  maximum: number,
): string {
  const candidate = value === undefined ? fallback : value;
  if (typeof candidate !== 'string') {
    throw new CampaignValidationError(`${label} is required`);
  }
  const normalized = candidate.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new CampaignValidationError(
      `${label} must be between ${minimum} and ${maximum.toLocaleString('en')} characters`,
    );
  }
  return normalized;
}

function enumValue<T extends string>(
  label: string,
  value: unknown,
  fallback: T | undefined,
  allowed: readonly T[],
  defaultValue: T,
): T {
  const candidate = value === undefined ? (fallback ?? defaultValue) : value;
  if (typeof candidate !== 'string') {
    throw new CampaignValidationError(`${label} is invalid`);
  }
  const normalized = candidate.toUpperCase();
  if (!allowed.includes(normalized as T)) {
    throw new CampaignValidationError(`${label} is invalid`);
  }
  return normalized as T;
}

function dateValue(label: string, value: unknown, fallback?: Date): Date {
  const candidate = value === undefined ? fallback : value;
  const date = candidate instanceof Date ? new Date(candidate) : new Date(String(candidate ?? ''));
  if (!Number.isFinite(date.getTime())) {
    throw new CampaignValidationError(`${label} must be a valid date and time`);
  }
  return date;
}

function audienceValue(value: unknown, fallback: string[] | undefined): string[] {
  const candidate = value === undefined ? (fallback ?? []) : value;
  if (!Array.isArray(candidate)) {
    throw new CampaignValidationError('Campaign audience must be a list');
  }
  if (candidate.length > 20) {
    throw new CampaignValidationError('Campaign audience may contain at most 20 groups');
  }
  const seen = new Set<string>();
  return candidate.map((item) => {
    if (typeof item !== 'string') {
      throw new CampaignValidationError('Campaign audience contains an invalid group');
    }
    const normalized = item.trim();
    if (normalized.length < 2 || normalized.length > 100) {
      throw new CampaignValidationError('Each audience group must be between 2 and 100 characters');
    }
    const key = normalized.toLocaleLowerCase('en');
    if (seen.has(key)) {
      throw new CampaignValidationError(`Campaign audience group ${normalized} is duplicated`);
    }
    seen.add(key);
    return normalized;
  });
}

function postCountValue(value: unknown, fallback?: number): number {
  const candidate = value === undefined ? (fallback ?? 3) : Number(value);
  if (!Number.isInteger(candidate) || candidate < 1 || candidate > 8) {
    throw new CampaignValidationError('Posts per day must be a whole number between 1 and 8');
  }
  return candidate;
}

function postingTimesValue(
  value: unknown,
  fallback: string[] | undefined,
  postsPerDay: number,
): string[] {
  const candidate = value === undefined ? (fallback ?? [...defaultCampaignPostingTimes]) : value;
  if (!Array.isArray(candidate) || candidate.length !== postsPerDay) {
    throw new CampaignValidationError(`Provide exactly ${postsPerDay} posting times`);
  }
  const times = candidate.map((item) => {
    if (typeof item !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(item.trim())) {
      throw new CampaignValidationError('Each posting time must use 24-hour HH:mm format');
    }
    return item.trim();
  });
  if (new Set(times).size !== times.length) {
    throw new CampaignValidationError('Posting times must be unique');
  }
  if (times.some((time, index) => index > 0 && time <= times[index - 1]!)) {
    throw new CampaignValidationError('Posting times must be in chronological order');
  }
  return times;
}
