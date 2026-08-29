export interface VisualFingerprint {
  id: string;
  /** Variants of one content idea share a sequence key and are scored as one scene. */
  sequenceKey?: string;
  medium: string;
  environment: string;
  cameraAngle: string;
  subject: string;
  dominantConcept: string;
  hasPeople: boolean;
  indoor: boolean;
}

export interface VisualDiversityResult {
  score: number;
  warnings: Array<{ id: string; recentId: string; matchingSignals: string[] }>;
  distribution: Record<string, number>;
}

export function scoreVisualDiversity(items: VisualFingerprint[]): VisualDiversityResult {
  if (!items.length) return { score: 0, warnings: [], distribution: {} };
  const sequence = collapsePlatformVariants(items);
  const warnings: VisualDiversityResult['warnings'] = [];
  const distribution: Record<string, number> = {};
  const categorical = ['medium', 'environment', 'cameraAngle', 'subject', 'dominantConcept'] as const;
  let repetitionPenalty = 0;
  for (const [index, item] of sequence.entries()) {
    distribution[item.medium] = (distribution[item.medium] ?? 0) + 1;
    for (const recent of sequence.slice(Math.max(0, index - 2), index)) {
      const matchingSignals = categorical.filter((key) => normal(item[key]) === normal(recent[key]));
      if (matchingSignals.length >= 3) {
        warnings.push({ id: item.id, recentId: recent.id, matchingSignals: [...matchingSignals] });
        repetitionPenalty += matchingSignals.length === 5 ? 10 : matchingSignals.length === 4 ? 7 : 4;
      }
    }
  }
  const ratios = Object.values(distribution).map((count) => count / sequence.length);
  const concentrationPenalty = Math.max(0, (Math.max(...ratios) - 0.3) * 100);
  const peopleRatio = sequence.filter((item) => item.hasPeople).length / sequence.length;
  const indoorRatio = sequence.filter((item) => item.indoor).length / sequence.length;
  const balancePenalty = Math.abs(peopleRatio - 0.67) * 12 + Math.abs(indoorRatio - 0.8) * 10;
  return {
    score: Math.max(0, Math.round(100 - repetitionPenalty - concentrationPenalty - balancePenalty)),
    warnings,
    distribution,
  };
}

function collapsePlatformVariants(items: VisualFingerprint[]): VisualFingerprint[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.sequenceKey?.trim() || item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normal(value: string): string {
  return value.trim().toLowerCase();
}
