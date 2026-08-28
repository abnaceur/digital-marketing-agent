import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DryRunPostizClient } from '../../packages/postiz-client/src/dry-run-client.js';
import { PostizApiError } from '../../packages/postiz-client/src/http-client.js';
import {
  PostizSubmissionService,
  providerSettings,
  writeContentPackage,
  type PublicationReservation,
  type SubmissionRepository,
  type SubmissionVariant,
} from '../../packages/postiz-client/src/submission.js';

class MemorySubmissionRepository implements SubmissionRepository {
  readonly publication: PublicationReservation = {
    id: 'publication-1',
    status: 'PENDING',
    uploads: [],
  };
  failures: Array<{ message: string; retryable: boolean }> = [];
  refreshes = 0;

  constructor(private readonly variants: SubmissionVariant[]) {}

  async loadVariants() {
    return this.variants;
  }

  async reserve() {
    return structuredClone(this.publication);
  }

  async recordUpload() {}

  async recordSubmitted(_publicationId: string, _post: unknown, scheduledAt?: Date) {
    this.publication.status = scheduledAt ? 'SCHEDULED' : 'SUBMITTED';
  }

  async recordFailure(_id: string, message: string, retryable: boolean) {
    this.failures.push({ message, retryable });
    this.publication.status = retryable ? 'PENDING' : 'FAILED';
  }

  async refreshContentStatus() {
    this.refreshes += 1;
  }
}

const variant: SubmissionVariant = {
  contentId: 'content-1',
  variantId: 'variant-1',
  platform: 'LINKEDIN',
  format: 'TEXT',
  sourceType: 'RESEARCH',
  caption: 'Read https://1122.com/programs for the specific details.',
  hashtags: ['builders'],
  scheduledAt: new Date('2026-08-20T08:00:00.000Z'),
  campaign: 'Sahara Applications',
  media: [],
};

describe('Postiz submission service', () => {
  it('schedules an approved variant once with deterministic UTM attribution', async () => {
    const client = new DryRunPostizClient([
      { id: 'linkedin-1', identifier: 'linkedin', name: '1122', disabled: false },
    ]);
    const repository = new MemorySubmissionRepository([variant]);
    const service = new PostizSubmissionService(client, repository);

    await expect(service.run()).resolves.toMatchObject({ scheduled: 1, failed: 0 });
    await expect(service.run()).resolves.toMatchObject({ skipped: 1 });
    const requests = client.records.filter((record) => record.operation === 'schedulePost');
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(requests[0]?.request)).toContain('utm_source=linkedin');
    expect(JSON.stringify(requests[0]?.request)).toContain('utm_content=content-1');
    expect(repository.refreshes).toBe(1);
  });

  it('keeps content pending when Postiz is offline', async () => {
    class OfflineClient extends DryRunPostizClient {
      override async getIntegrations() {
        throw new PostizApiError('offline', 0, undefined, true);
      }
    }
    const repository = new MemorySubmissionRepository([variant]);
    const result = await new PostizSubmissionService(new OfflineClient(), repository).run();

    expect(result).toMatchObject({ pending: 1, failed: 0 });
    expect(repository.publication.status).toBe('PENDING');
    expect(repository.failures).toEqual([{ message: 'offline', retryable: true }]);
  });

  it('does not contact Postiz after the repository rejects a daily quota reservation', async () => {
    const client = new DryRunPostizClient([
      { id: 'linkedin-1', identifier: 'linkedin', name: '1122', disabled: false },
    ]);
    const repository = new MemorySubmissionRepository([variant]);
    repository.reserve = async () => ({
      id: '',
      status: 'PENDING',
      uploads: [],
      quotaExceeded: true,
      dailyLimit: 1,
    });
    const result = await new PostizSubmissionService(client, repository).run();

    expect(result).toMatchObject({ quotaLimited: 1, skipped: 1, submitted: 0, scheduled: 0 });
    expect(client.records.some((record) => record.operation === 'schedulePost')).toBe(false);
  });

  it('maps required provider settings for current core platforms', () => {
    expect(providerSettings(variant, 'x')).toMatchObject({
      __type: 'x',
      who_can_reply_post: 'everyone',
    });
    expect(providerSettings({ ...variant, title: 'A builder lesson' }, 'youtube')).toMatchObject({
      __type: 'youtube',
      title: 'A builder lesson',
      type: 'public',
      selfDeclaredMadeForKids: 'no',
    });
    expect(providerSettings(variant, 'instagram')).toMatchObject({
      __type: 'instagram',
      post_type: 'post',
    });
  });

  it('writes a traceable platform content package before submission', async () => {
    const root = await mkdtemp(join(tmpdir(), '1122-package-'));
    try {
      const path = await writeContentPackage(root, variant, 'A final attributed caption');
      expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({
        contentId: 'content-1',
        variantId: 'variant-1',
        platform: 'LINKEDIN',
        caption: 'A final attributed caption',
        metadata: { sourceType: 'RESEARCH', format: 'TEXT' },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
