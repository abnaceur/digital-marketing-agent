import { describe, expect, it } from 'vitest';
import {
  MetricsSyncService,
  publicationState,
  type MetricsRepository,
  type PublicationForSync,
} from '../../packages/analytics/src/sync.js';
import type { PostizClient } from '../../packages/postiz-client/src/types.js';

class MemoryMetricsRepository implements MetricsRepository {
  states: string[] = [];
  snapshots: unknown[] = [];
  errors: string[] = [];

  constructor(private readonly publications: PublicationForSync[]) {}

  async loadPublications() {
    return this.publications;
  }

  async updatePublication(_publication: PublicationForSync, state: string) {
    this.states.push(state);
  }

  async storeMetrics(_publicationId: string, raw: unknown, normalized: unknown) {
    this.snapshots.push({ raw, normalized });
  }

  async recordSyncError(_publicationId: string, message: string) {
    this.errors.push(message);
  }
}

const publication: PublicationForSync = {
  id: 'publication-1',
  contentId: 'content-1',
  postizPostId: 'post-1',
  postizIntegrationId: 'linkedin-1',
  status: 'SCHEDULED',
  scheduledAt: new Date('2026-08-14T08:00:00.000Z'),
  createdAt: new Date('2026-08-13T08:00:00.000Z'),
};

describe('Postiz metrics synchronization', () => {
  it('synchronizes publication state and preserves raw plus normalized metrics', async () => {
    const client = {
      getPost: async () => ({
        id: 'post-1',
        integrationId: 'linkedin-1',
        releaseURL: 'https://linkedin.com/posts/1',
      }),
      getAnalytics: async () => [
        { label: 'Impressions', data: [{ total: '1500', date: '2026-08-14' }] },
        { label: 'Likes', data: [{ total: '35', date: '2026-08-14' }] },
      ],
    } as unknown as PostizClient;
    const repository = new MemoryMetricsRepository([publication]);

    await expect(new MetricsSyncService(client, repository).run()).resolves.toMatchObject({
      synchronized: 1,
      published: 1,
      metricSnapshots: 1,
      failed: 0,
    });
    expect(repository.states).toEqual(['PUBLISHED']);
    expect(repository.snapshots).toEqual([
      expect.objectContaining({ normalized: { impressions: 1500, likes: 35 } }),
    ]);
  });

  it('does not mark missing posts as published and records the sync error', async () => {
    const client = {
      getPost: async () => undefined,
    } as unknown as PostizClient;
    const repository = new MemoryMetricsRepository([publication]);
    const result = await new MetricsSyncService(client, repository).run();
    expect(result.failed).toBe(1);
    expect(repository.errors[0]).toMatch(/did not return/);
  });

  it('derives state without treating a past unpublished post as published', () => {
    expect(
      publicationState({ id: '1', integrationId: 'i', releaseURL: 'https://example.com/post' }),
    ).toBe('PUBLISHED');
    expect(
      publicationState({
        id: '2',
        integrationId: 'i',
        publishDate: new Date(Date.now() + 60_000).toISOString(),
      }),
    ).toBe('SCHEDULED');
    expect(publicationState({ id: '3', integrationId: 'i' })).toBe('SUBMITTED');
  });
});
