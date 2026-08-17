import type { ContentState } from './types.js';

const transitions: Readonly<Record<ContentState, readonly ContentState[]>> = {
  IDEA: ['RESEARCHING', 'REJECTED', 'SKIPPED'],
  RESEARCHING: ['DRAFT', 'REJECTED', 'FAILED', 'SKIPPED'],
  DRAFT: ['MEDIA_GENERATING', 'REVIEW', 'REJECTED', 'FAILED'],
  MEDIA_GENERATING: ['REVIEW', 'FAILED'],
  REVIEW: ['DRAFT', 'APPROVED', 'REJECTED'],
  APPROVED: ['POSTIZ_PENDING', 'POSTIZ_SUBMITTED', 'REJECTED'],
  POSTIZ_PENDING: ['POSTIZ_SUBMITTED', 'FAILED'],
  POSTIZ_SUBMITTED: ['SCHEDULED', 'PUBLISHED', 'FAILED'],
  SCHEDULED: ['PUBLISHED', 'FAILED'],
  PUBLISHED: [],
  REJECTED: ['DRAFT'],
  FAILED: ['RESEARCHING', 'DRAFT', 'MEDIA_GENERATING', 'POSTIZ_PENDING'],
  SKIPPED: [],
};

export function canTransition(from: ContentState, to: ContentState): boolean {
  return transitions[from].includes(to);
}

export function assertTransition(from: ContentState, to: ContentState): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid content state transition: ${from} -> ${to}`);
  }
}
