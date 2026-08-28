import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { addUtmTags, type Platform } from '@1122/shared';
import { PostizApiError } from './http-client.js';
import type {
  PostizClient,
  PostizIntegration,
  PostizMedia,
  PostizPost,
  PostTarget,
} from './types.js';

export interface SubmissionMedia {
  id: string;
  path: string;
  mimeType: string;
  kind: string;
}

export interface SubmissionVariant {
  contentId: string;
  variantId: string;
  platform: Platform;
  format: string;
  sourceType: string;
  title?: string;
  caption?: string;
  description?: string;
  hashtags: string[];
  scheduledAt?: Date;
  campaignId?: string;
  campaign?: string;
  media: SubmissionMedia[];
}

export interface PublicationReservation {
  id: string;
  status: 'PENDING' | 'SUBMITTED' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED';
  postizPostId?: string;
  uploads: Array<{ mediaAssetId: string; postizMediaId: string; postizMediaPath: string }>;
  quotaExceeded?: boolean;
  dailyLimit?: number;
}

export interface SubmissionRepository {
  loadVariants(limit: number, contentId?: string): Promise<SubmissionVariant[]>;
  reserve(
    variant: SubmissionVariant,
    integrationId?: string,
    requestSnapshot?: unknown,
  ): Promise<PublicationReservation>;
  recordUpload(publicationId: string, mediaAssetId: string, media: PostizMedia): Promise<void>;
  recordSubmitted(publicationId: string, post: PostizPost, scheduledAt?: Date): Promise<void>;
  recordFailure(publicationId: string, message: string, retryable: boolean): Promise<void>;
  refreshContentStatus(contentId: string): Promise<void>;
}

export interface SubmissionOptions {
  dryRun?: boolean;
  integrationIds?: Partial<Record<Platform, string>>;
  packageRoot?: string;
}

export interface SubmissionResult {
  considered: number;
  submitted: number;
  scheduled: number;
  pending: number;
  failed: number;
  skipped: number;
  quotaLimited: number;
}

const integrationAliases: Record<Platform, string[]> = {
  INSTAGRAM: ['instagram', 'instagram-standalone'],
  FACEBOOK: ['facebook'],
  LINKEDIN: ['linkedin', 'linkedin-page'],
  YOUTUBE: ['youtube'],
  X: ['x'],
  TIKTOK: ['tiktok'],
  THREADS: ['threads'],
};

export class PostizSubmissionService {
  constructor(
    private readonly client: PostizClient,
    private readonly repository: SubmissionRepository,
    private readonly options: SubmissionOptions = {},
  ) {}

  async run(limit = 50, contentId?: string): Promise<SubmissionResult> {
    const variants = await this.repository.loadVariants(limit, contentId);
    const result: SubmissionResult = {
      considered: variants.length,
      submitted: 0,
      scheduled: 0,
      pending: 0,
      failed: 0,
      skipped: 0,
      quotaLimited: 0,
    };
    let integrations: PostizIntegration[] = [];
    let connectionError: unknown;
    try {
      integrations = await this.client.getIntegrations();
    } catch (error) {
      connectionError = error;
    }

    for (const variant of variants) {
      const integration = resolveIntegration(variant.platform, integrations, this.options);
      const reservation = await this.repository.reserve(variant, integration?.id);
      if (reservation.quotaExceeded) {
        result.skipped += 1;
        result.quotaLimited += 1;
        continue;
      }
      if (['SUBMITTED', 'SCHEDULED', 'PUBLISHED'].includes(reservation.status)) {
        result.skipped += 1;
        continue;
      }
      if (reservation.status === 'FAILED') {
        result.skipped += 1;
        continue;
      }
      if (connectionError) {
        await this.repository.recordFailure(
          reservation.id,
          errorMessage(connectionError),
          isRetryable(connectionError),
        );
        await this.repository.refreshContentStatus(variant.contentId);
        result.pending += 1;
        continue;
      }
      if (!integration) {
        await this.repository.recordFailure(
          reservation.id,
          `No unique enabled Postiz integration is configured for ${variant.platform}`,
          false,
        );
        await this.repository.refreshContentStatus(variant.contentId);
        result.failed += 1;
        continue;
      }

      try {
        const uploaded = new Map(
          reservation.uploads.map((item) => [
            item.mediaAssetId,
            { id: item.postizMediaId, path: item.postizMediaPath },
          ]),
        );
        for (const asset of variant.media) {
          if (uploaded.has(asset.id)) continue;
          const data = await readFile(asset.path);
          const media = await this.client.uploadMedia({
            name: basename(asset.path),
            data: new Blob([data], { type: asset.mimeType }),
          });
          await this.repository.recordUpload(reservation.id, asset.id, media);
          uploaded.set(asset.id, { id: media.id, path: media.path });
        }

        const content = buildPostContent(variant);
        const target: PostTarget = {
          integrationId: integration.id,
          value: [
            {
              content,
              image: variant.media.map((asset) => uploaded.get(asset.id)!).filter(Boolean),
            },
          ],
          settings: providerSettings(variant, integration.identifier),
        };
        const contentPackagePath = this.options.packageRoot
          ? await writeContentPackage(this.options.packageRoot, variant, content)
          : undefined;
        await this.repository.reserve(variant, integration.id, {
          target,
          scheduledAt: variant.scheduledAt,
          ...(contentPackagePath ? { contentPackagePath } : {}),
        });

        const reconciled = await findExistingPost(this.client, variant, integration.id, content);
        const posts = reconciled
          ? [reconciled]
          : variant.scheduledAt
            ? await this.client.schedulePost({
                scheduledAt: variant.scheduledAt.toISOString(),
                idempotencyKey: publicationKey(variant.variantId),
                targets: [target],
              })
            : await this.client.createPost({
                type: 'draft',
                idempotencyKey: publicationKey(variant.variantId),
                targets: [target],
              });
        const post = posts.find((item) => item.integrationId === integration.id) ?? posts[0];
        if (!post) throw new Error('Postiz returned no post identifier');
        await this.repository.recordSubmitted(reservation.id, post, variant.scheduledAt);
        await this.repository.refreshContentStatus(variant.contentId);
        if (variant.scheduledAt) result.scheduled += 1;
        else result.submitted += 1;
      } catch (error) {
        const retryable = isRetryable(error);
        await this.repository.recordFailure(reservation.id, errorMessage(error), retryable);
        await this.repository.refreshContentStatus(variant.contentId);
        if (retryable) result.pending += 1;
        else result.failed += 1;
      }
    }
    return result;
  }
}

export async function writeContentPackage(
  root: string,
  variant: SubmissionVariant,
  caption: string,
): Promise<string> {
  const path = resolve(root, variant.contentId, `${variant.variantId}.json`);
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    temporary,
    JSON.stringify(
      {
        contentId: variant.contentId,
        variantId: variant.variantId,
        platform: variant.platform,
        caption,
        media: variant.media.map((asset) => asset.path),
        scheduledAt: variant.scheduledAt?.toISOString() ?? null,
        campaignId: variant.campaignId ?? null,
        metadata: { sourceType: variant.sourceType, format: variant.format },
      },
      null,
      2,
    ),
    { encoding: 'utf8', flag: 'wx' },
  );
  await rename(temporary, path);
  return path;
}

export function publicationKey(variantId: string): string {
  return `1122:variant:${variantId}:v1`;
}

export function resolveIntegration(
  platform: Platform,
  integrations: PostizIntegration[],
  options: SubmissionOptions,
): PostizIntegration | undefined {
  const configuredId = options.integrationIds?.[platform];
  if (configuredId) return integrations.find((item) => item.id === configuredId);
  const matches = integrations.filter(
    (item) => !item.disabled && integrationAliases[platform].includes(item.identifier),
  );
  if (matches.length === 1) return matches[0];
  if (options.dryRun && matches.length === 0) {
    return {
      id: `dry-run-${platform.toLowerCase()}`,
      identifier: integrationAliases[platform][0]!,
      name: `${platform} dry run`,
      disabled: false,
    };
  }
  return undefined;
}

export function providerSettings(
  variant: Pick<SubmissionVariant, 'format' | 'title' | 'hashtags' | 'sourceType' | 'media'>,
  identifier: string,
): Record<string, unknown> & { __type: string } {
  if (identifier === 'x') {
    return {
      __type: 'x',
      who_can_reply_post: 'everyone',
      made_with_ai: variant.media.some((asset) => asset.kind === 'IMAGE_BRANDED'),
    };
  }
  if (identifier === 'instagram' || identifier === 'instagram-standalone') {
    return { __type: identifier, post_type: 'post', is_trial_reel: false, collaborators: [] };
  }
  if (identifier === 'youtube') {
    return {
      __type: 'youtube',
      title: (variant.title ?? '1122 Builder Insight').slice(0, 100),
      type: 'public',
      selfDeclaredMadeForKids: 'no',
      tags: variant.hashtags.map((tag) => ({ value: tag, label: tag })),
    };
  }
  if (identifier === 'tiktok') {
    return {
      __type: 'tiktok',
      title: (variant.title ?? '').slice(0, 90),
      privacy_level: 'PUBLIC_TO_EVERYONE',
      duet: false,
      stitch: false,
      comment: true,
      autoAddMusic: 'no',
      brand_content_toggle: false,
      brand_organic_toggle: false,
      video_made_with_ai: false,
      content_posting_method: 'DIRECT_POST',
    };
  }
  return { __type: identifier };
}

function buildPostContent(variant: SubmissionVariant): string {
  const base = variant.description ?? variant.caption ?? variant.title ?? '';
  const withTags = variant.hashtags.length
    ? `${base}\n\n${variant.hashtags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join(' ')}`
    : base;
  return withTags.replace(/https?:\/\/[^\s)\]}]+/gu, (url) => {
    try {
      return addUtmTags({
        url,
        source: variant.platform,
        campaign: variant.campaign ?? 'organic',
        contentId: variant.contentId,
      }).toString();
    } catch {
      return url;
    }
  });
}

async function findExistingPost(
  client: PostizClient,
  variant: SubmissionVariant,
  integrationId: string,
  content: string,
): Promise<PostizPost | undefined> {
  if (!variant.scheduledAt) return undefined;
  const start = new Date(variant.scheduledAt.getTime() - 86_400_000).toISOString();
  const end = new Date(variant.scheduledAt.getTime() + 86_400_000).toISOString();
  const posts = await client.getPosts({ startDate: start, endDate: end });
  return posts.find((post) => post.integrationId === integrationId && post.content === content);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 2_000) : 'Unknown Postiz failure';
}

function isRetryable(error: unknown): boolean {
  return error instanceof PostizApiError ? error.retryable : true;
}
