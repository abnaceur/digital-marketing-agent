import { describe, expect, it } from 'vitest';
import { DryRunPostizClient } from '../../packages/postiz-client/src/dry-run-client.js';
import { verifyPublicationReadiness } from '../../apps/api/src/publication-readiness.js';
import type { PostizClient } from '../../packages/postiz-client/src/types.js';

const content = {
  id: 'content-1',
  status: 'REVIEW',
  humanVoiceScore: 100,
  originalityScore: 100,
  brandScore: 100,
  factConfidence: 100,
  editorialScore: 95,
  reviews: [{ decision: 'PASS' }],
  variants: [
    {
      platform: 'INSTAGRAM' as const,
      scheduledAt: null,
      mediaAssetIds: ['media-1'],
    },
    { platform: 'LINKEDIN' as const, scheduledAt: null, mediaAssetIds: [] },
    { platform: 'X' as const, scheduledAt: null, mediaAssetIds: [] },
  ],
};

const integrations = [
  { id: 'ig-1', identifier: 'instagram', name: '1122 Instagram', disabled: false },
  { id: 'li-1', identifier: 'linkedin', name: '1122 LinkedIn', disabled: false },
  { id: 'x-1', identifier: 'x', name: '1122 X', disabled: false },
];

describe('publication readiness', () => {
  it('verifies quality, media, Postiz connectivity, and every target channel', async () => {
    const result = await verifyPublicationReadiness(content, {
      client: new DryRunPostizClient(integrations),
      publishingEnabled: true,
      integrationIds: {},
      mediaAssets: [{ id: 'media-1', path: '/app/generated/image.png' }],
      fileAccessible: async () => true,
    });
    expect(result).toMatchObject({ ready: true, postizConnected: true, blockers: [] });
    expect(result.channels).toEqual([
      expect.objectContaining({ platform: 'INSTAGRAM', ready: true, integrationId: 'ig-1' }),
      expect.objectContaining({ platform: 'LINKEDIN', ready: true, integrationId: 'li-1' }),
      expect.objectContaining({ platform: 'X', ready: true, integrationId: 'x-1' }),
    ]);
  });

  it('fails closed when live submission is disabled', async () => {
    const result = await verifyPublicationReadiness(content, {
      client: new DryRunPostizClient(integrations),
      publishingEnabled: false,
      integrationIds: {},
      mediaAssets: [{ id: 'media-1', path: '/app/generated/image.png' }],
      fileAccessible: async () => true,
    });
    expect(result.ready).toBe(false);
    expect(result.blockers).toContain('POSTIZ_SUBMISSION_DISABLED');
  });

  it('reports missing channels and inaccessible media', async () => {
    const result = await verifyPublicationReadiness(content, {
      client: new DryRunPostizClient([]),
      publishingEnabled: true,
      integrationIds: {},
      mediaAssets: [{ id: 'media-1', path: '/app/generated/image.png' }],
      fileAccessible: async () => false,
    });
    expect(result.ready).toBe(false);
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        'MISSING_OR_AMBIGUOUS_INSTAGRAM_INTEGRATION',
        'MISSING_OR_AMBIGUOUS_LINKEDIN_INTEGRATION',
        'MISSING_OR_AMBIGUOUS_X_INTEGRATION',
        'MEDIA_NOT_ACCESSIBLE_media-1',
      ]),
    );
  });

  it('reports an unavailable Postiz service without falsely reporting missing integrations', async () => {
    const unavailableClient = {
      isConnected: async () => {
        throw new Error('Postiz returned 502');
      },
    } as unknown as PostizClient;
    const result = await verifyPublicationReadiness(content, {
      client: unavailableClient,
      publishingEnabled: true,
      integrationIds: {},
      mediaAssets: [{ id: 'media-1', path: '/app/generated/image.png' }],
      fileAccessible: async () => true,
    });

    expect(result.ready).toBe(false);
    expect(result.blockers).toContain('POSTIZ_UNAVAILABLE');
    expect(result.blockers.some((blocker) => blocker.includes('MISSING_OR_AMBIGUOUS'))).toBe(false);
  });
});
