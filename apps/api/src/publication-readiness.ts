import { access } from 'node:fs/promises';
import type { Platform } from '@1122/database';
import {
  resolveIntegration,
  resolveRuntimeMediaPath,
  type PostizClient,
  type PostizIntegration,
} from '@1122/postiz-client';

export interface PublicationReadinessContent {
  id: string;
  status: string;
  humanVoiceScore: number | null;
  originalityScore: number | null;
  brandScore: number | null;
  factConfidence: number | null;
  editorialScore: number | null;
  reviews: Array<{ decision: string }>;
  variants: Array<{
    platform: Platform;
    scheduledAt: Date | null;
    mediaAssetIds: string[];
  }>;
}

export interface PublicationReadinessDependencies {
  client: PostizClient;
  publishingEnabled: boolean;
  integrationIds: Partial<Record<Platform, string>>;
  mediaAssets: Array<{ id: string; path: string }>;
  now?: Date;
  fileAccessible?: (path: string) => Promise<boolean>;
}

export async function verifyPublicationReadiness(
  content: PublicationReadinessContent,
  dependencies: PublicationReadinessDependencies,
) {
  const blockers = new Set<string>();
  if (!['REVIEW', 'APPROVED', 'POSTIZ_PENDING'].includes(content.status)) {
    blockers.add('CONTENT_NOT_REVIEWABLE_OR_APPROVED');
  }
  if (content.reviews[0]?.decision !== 'PASS') blockers.add('EDITORIAL_REVIEW_NOT_PASSED');
  if ((content.humanVoiceScore ?? 0) < 85) blockers.add('HUMAN_VOICE_BELOW_THRESHOLD');
  if ((content.originalityScore ?? 0) < 75) blockers.add('ORIGINALITY_BELOW_THRESHOLD');
  if ((content.brandScore ?? 0) < 95) blockers.add('BRAND_VALIDATION_INCOMPLETE');
  if ((content.factConfidence ?? 0) < 95) blockers.add('CLAIMS_NOT_SUPPORTED');
  if ((content.editorialScore ?? 0) < 85) blockers.add('EDITORIAL_BELOW_THRESHOLD');
  if (!content.variants.length) blockers.add('NO_PLATFORM_VARIANTS');
  if (!dependencies.publishingEnabled) blockers.add('POSTIZ_SUBMISSION_DISABLED');

  let integrations: PostizIntegration[] = [];
  let postizConnected = false;
  let integrationsAvailable = false;
  if (dependencies.publishingEnabled) {
    try {
      postizConnected = await dependencies.client.isConnected();
      if (!postizConnected) blockers.add('POSTIZ_NOT_CONNECTED');
      integrations = await dependencies.client.getIntegrations();
      integrationsAvailable = true;
    } catch {
      blockers.add('POSTIZ_UNAVAILABLE');
    }
  }

  const assetsById = new Map(dependencies.mediaAssets.map((asset) => [asset.id, asset]));
  const fileAccessible = dependencies.fileAccessible ?? defaultFileAccessible;
  const now = dependencies.now ?? new Date();
  const channels = [];
  for (const variant of content.variants) {
    const channelBlockers: string[] = [];
    const integration = resolveIntegration(variant.platform, integrations, {
      dryRun: false,
      integrationIds: dependencies.integrationIds,
    });
    if (dependencies.publishingEnabled && integrationsAvailable && !integration) {
      channelBlockers.push(`MISSING_OR_AMBIGUOUS_${variant.platform}_INTEGRATION`);
    }
    if (variant.scheduledAt && variant.scheduledAt.getTime() <= now.getTime() + 5 * 60_000) {
      channelBlockers.push(`STALE_${variant.platform}_SCHEDULE`);
    }
    for (const mediaAssetId of variant.mediaAssetIds) {
      const asset = assetsById.get(mediaAssetId);
      if (!asset) {
        channelBlockers.push(`MISSING_MEDIA_ASSET_${mediaAssetId}`);
        continue;
      }
      const runtimePath = resolveRuntimeMediaPath(asset.path);
      if (!(await fileAccessible(runtimePath))) {
        channelBlockers.push(`MEDIA_NOT_ACCESSIBLE_${mediaAssetId}`);
      }
    }
    for (const blocker of channelBlockers) blockers.add(blocker);
    channels.push({
      platform: variant.platform,
      ready: channelBlockers.length === 0,
      scheduledAt: variant.scheduledAt?.toISOString() ?? null,
      integrationId: integration?.id ?? null,
      blockers: channelBlockers,
    });
  }

  return {
    contentId: content.id,
    ready: blockers.size === 0,
    publishingEnabled: dependencies.publishingEnabled,
    postizConnected,
    blockers: [...blockers],
    channels,
  };
}

async function defaultFileAccessible(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
