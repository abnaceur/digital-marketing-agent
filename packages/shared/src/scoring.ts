import type { ClipSignals, EditorialSignals, TrendSignals } from './types.js';

const clamp = (value: number): number => Math.max(0, Math.min(100, value));

function assertSignals(signals: object): void {
  for (const [name, value] of Object.entries(signals)) {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new RangeError(`${name} must be a finite score between 0 and 100`);
    }
  }
}

export function scoreTrend(signals: TrendSignals): number {
  assertSignals(signals);
  const weighted =
    signals.relevanceTo1122 * 0.3 +
    signals.originalityOpportunity * 0.2 +
    signals.educationalValue * 0.2 +
    signals.freshness * 0.15 +
    signals.audienceInterest * 0.15;
  const saturationPenalty = signals.saturation * 0.2;
  return Math.round(clamp(weighted - saturationPenalty));
}

export function scoreClip(signals: ClipSignals): number {
  assertSignals(signals);
  return Math.round(
    signals.hookStrength * 0.2 +
      signals.contextIndependence * 0.2 +
      signals.clarity * 0.15 +
      signals.educationalValue * 0.15 +
      signals.relevanceTo1122 * 0.15 +
      signals.originality * 0.1 +
      signals.audiovisualQuality * 0.05,
  );
}

export function scoreEditorial(signals: EditorialSignals): number {
  assertSignals(signals);
  return Math.round(
    signals.meaningfulness * 0.2 +
      signals.humanVoice * 0.2 +
      signals.originality * 0.15 +
      signals.brandAlignment * 0.15 +
      signals.factualConfidence * 0.15 +
      signals.clarity * 0.1 +
      signals.platformFit * 0.05,
  );
}
