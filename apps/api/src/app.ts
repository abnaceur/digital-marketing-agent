import cors from '@fastify/cors';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { Client, Connection } from '@temporalio/client';
import type { Prisma } from '@prisma/client';
import {
  ApprovalPolicyError,
  ApprovalService,
  editorialFeedbackReasons,
  PrismaApprovalRepository,
  type ContentEdit,
  type EditorialFeedbackReason,
} from '@1122/ai';
import { prisma } from '@1122/database';
import { sha256File } from '@1122/media';
import {
  createPostizClient,
  createPostizReadClient,
  integrationIdsFromEnv,
  PostizSubmissionService,
  PrismaSubmissionRepository,
  resolveRuntimeMediaPath,
} from '@1122/postiz-client';
import {
  platforms,
  schedulePlatformVariant,
  targetPlatformsForSource,
  type Platform,
} from '@1122/shared';
import { adminAuthDecision, safeSettingsKey } from './security.js';
import { storageReady, tcpReady } from './health.js';
import { verifyPublicationReadiness } from './publication-readiness.js';
import { CodexRuntime } from './codex-runtime.js';
import { buildPerformanceDashboard } from './performance-insights.js';
import { SettingValidationError, validateSettingValue } from './settings-validation.js';
import { acceptedVideoMimeTypes, storeVideoUpload, VideoUploadError } from './video-upload.js';
import { parseByteRange, videoMimeType } from './video-playback.js';
import {
  CampaignValidationError,
  validateCampaignValues,
  type CampaignValues,
} from './campaigns.js';
import {
  MARKETING_WORKFORCE_TASKS,
  validTaskReference,
  workforceTask,
  workforceTokenDecision,
  type MarketingWorkforceUpdate,
} from './workforce-api.js';
import {
  authenticatedAdmin,
  changeAdminPassword,
  clearSessionCookie,
  createSessionCookie,
  LoginAttemptLimiter,
  loginAdmin,
  logoutAdmin,
  type AuthenticatedAdmin,
} from './auth.js';

function approvalMode(): 'MANUAL' | 'AUTO_SAFE' {
  const value = process.env.APPROVAL_MODE;
  return value === 'AUTO_SAFE' ? value : 'MANUAL';
}

function actor(headers: Record<string, unknown>): string {
  const value = headers['x-admin-actor'];
  return typeof value === 'string' && /^[\w .@-]{1,100}$/u.test(value) ? value : 'admin';
}

function errorFromMetadata(metadata: unknown): string | undefined {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined;
  const error = (metadata as Record<string, unknown>).error;
  return typeof error === 'string' ? error : undefined;
}

const visualDirectionStringFields = [
  'builderMedium', 'visualConcept', 'scene', 'visualStory', 'environment', 'subjects',
  'visualMetaphor', 'emotion', 'instagramComposition', 'xComposition',
  'linkedinComposition', 'sourceAsset', 'generatedMediaStatus', 'cameraAngle',
  'dominantConcept', 'userGuidance',
] as const;

function validatedVisualDirection(value: unknown): Prisma.InputJsonObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const result: Record<string, Prisma.InputJsonValue> = {};
  for (const field of visualDirectionStringFields) {
    const item = source[field];
    if (typeof item !== 'string' || !item.trim() || item.length > 2_000) return null;
    result[field] = item.trim();
  }
  for (const field of ['objects', 'prohibitedElements'] as const) {
    const items = source[field];
    if (!Array.isArray(items) || items.length > 30 || items.some((item) => typeof item !== 'string' || !item.trim() || item.length > 200)) return null;
    result[field] = items.map((item) => (item as string).trim());
  }
  for (const field of ['realMediaAvailable', 'hasPeople', 'indoor'] as const) {
    if (typeof source[field] !== 'boolean') return null;
    result[field] = source[field];
  }
  return result;
}

function approvalError(
  error: unknown,
  reply: { code: (status: number) => { send: (body: unknown) => unknown } },
) {
  if (!(error instanceof ApprovalPolicyError)) throw error;
  const status = error.code === 'NOT_FOUND' ? 404 : error.code === 'INVALID_EDIT' ? 400 : 409;
  return reply
    .code(status)
    .send({ error: error.message, code: error.code, reasons: error.reasons });
}

function resolveAccessibleMediaPath(storedPath: string): string | null {
  const candidate = resolve(resolveRuntimeMediaPath(storedPath));
  const allowedRoots = [
    resolve(process.env.MEDIA_ROOT ?? './materials'),
    resolve(process.env.GENERATED_ROOT ?? './generated'),
  ];
  const allowed = allowedRoots.some((root) => {
    const fromRoot = relative(root, candidate);
    return fromRoot === '' || (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`));
  });
  return allowed ? candidate : null;
}

async function forceApproveContent(contentId: string, approvedBy: string, reason?: string) {
  const content = await prisma.content.findUnique({
    where: { id: contentId },
    include: { variants: true },
  });
  if (!content) return null;
  if (content.variants.length === 0) {
    throw new ApprovalPolicyError(
      'INVALID_STATE',
      'Content must contain at least one platform variant before it can be force approved',
    );
  }
  if (['POSTIZ_SUBMITTED', 'SCHEDULED', 'PUBLISHED'].includes(content.status)) {
    throw new ApprovalPolicyError(
      'INVALID_STATE',
      'Content that has already been submitted, scheduled, or published cannot be force approved again',
    );
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.content.update({
      where: { id: contentId },
      data: { status: 'APPROVED' },
    });
    await tx.auditLog.create({
      data: {
        actor: approvedBy,
        action: 'CONTENT_FORCE_APPROVED',
        entityType: 'Content',
        entityId: contentId,
        before: {
          status: content.status,
          humanVoiceScore: content.humanVoiceScore,
          originalityScore: content.originalityScore,
          brandScore: content.brandScore,
          factConfidence: content.factConfidence,
          editorialScore: content.editorialScore,
        },
        after: { status: updated.status },
        metadata: {
          override: true,
          reason: reason?.trim().slice(0, 1_000) || 'Operator explicitly overrode quality gates',
        },
      },
    });
    return { contentId, status: updated.status, forced: true };
  });
}

const postizChannelIdentifiers: Record<Platform, string[]> = {
  INSTAGRAM: ['instagram', 'instagram-standalone'],
  FACEBOOK: ['facebook'],
  LINKEDIN: ['linkedin', 'linkedin-page'],
  YOUTUBE: ['youtube'],
  X: ['x'],
  TIKTOK: ['tiktok'],
  THREADS: ['threads'],
};

export function buildApp() {
  const app = Fastify({ logger: true });
  const authenticatedUsers = new WeakMap<object, AuthenticatedAdmin>();
  const loginAttempts = new LoginAttemptLimiter();
  for (const mimeType of acceptedVideoMimeTypes) {
    app.addContentTypeParser(mimeType, (_request, payload, done) => done(null, payload));
  }
  const codexRuntime = new CodexRuntime();
  const approvals = new ApprovalService(new PrismaApprovalRepository(prisma), approvalMode());
  const postizClient = createPostizClient();
  const postizReadClient = createPostizReadClient();
  const postizIntegrationIds = integrationIdsFromEnv();
  const postizSubmission = new PostizSubmissionService(
    postizClient,
    new PrismaSubmissionRepository(prisma),
    {
      dryRun: process.env.POSTIZ_SUBMISSION_ENABLED !== 'true',
      integrationIds: postizIntegrationIds,
      packageRoot: process.env.CONTENT_PACKAGE_ROOT ?? './generated/content-packages',
    },
  );

  const publicationReadiness = async (contentId: string) => {
    const content = await prisma.content.findUnique({
      where: { id: contentId },
      include: { variants: true, reviews: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!content) return null;
    const mediaIds = content.variants.flatMap((variant) => variant.mediaAssetIds);
    const mediaAssets = await prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true, path: true },
    });
    return verifyPublicationReadiness(content, {
      client: postizClient,
      publishingEnabled: process.env.POSTIZ_SUBMISSION_ENABLED === 'true',
      integrationIds: postizIntegrationIds,
      mediaAssets,
    });
  };
  const allowedOrigins = (process.env.ADMIN_ALLOWED_ORIGINS ?? 'http://localhost:4101')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  void app.register(cors, { origin: allowedOrigins, credentials: true });
  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?', 1)[0] ?? request.url;
    if (path.startsWith('/workforce/v1/')) {
      const supplied = request.headers.authorization?.replace(/^Bearer\s+/iu, '');
      const decision = workforceTokenDecision(supplied, process.env.WORKFORCE_INTEGRATION_TOKEN);
      if (!decision.allowed) {
        return reply.code(decision.status).send({ error: decision.error });
      }
      return;
    }
    if (!path.startsWith('/api/')) return;
    if (['/api/auth/login', '/api/auth/session', '/api/auth/logout'].includes(path)) {
      const origin = request.headers.origin;
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
        origin &&
        !allowedOrigins.includes(origin)
      ) {
        return reply
          .code(403)
          .send({ error: 'The request origin is not allowed.', code: 'ORIGIN_DENIED' });
      }
      return;
    }

    const legacyToken = request.headers['x-admin-token'];
    if (typeof legacyToken === 'string') {
      const decision = adminAuthDecision({
        path,
        token: legacyToken,
        ...(process.env.ADMIN_API_TOKEN ? { configuredToken: process.env.ADMIN_API_TOKEN } : {}),
        ...(process.env.NODE_ENV ? { nodeEnv: process.env.NODE_ENV } : {}),
      });
      if (!decision.allowed) {
        return reply.code(decision.status ?? 401).send({ error: decision.error });
      }
      request.headers['x-admin-actor'] = 'legacy-admin';
      return;
    }

    const session = await authenticatedAdmin(request.headers.cookie);
    if (!session) {
      return reply.code(401).send({
        error: 'Sign in to access Marketing Intelligence.',
        code: 'AUTH_REQUIRED',
      });
    }
    authenticatedUsers.set(request, session.user);
    request.headers['x-admin-actor'] = session.user.email;
    if (session.user.mustChangePassword && path !== '/api/auth/change-password') {
      return reply.code(403).send({
        error: 'Change the temporary password before continuing.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    const origin = request.headers.origin;
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      origin &&
      !allowedOrigins.includes(origin)
    ) {
      return reply
        .code(403)
        .send({ error: 'The request origin is not allowed.', code: 'ORIGIN_DENIED' });
    }
  });

  app.get('/health', async () => ({ status: 'ok', service: '1122-marketing-api' }));
  app.get('/health/live', async () => ({ status: 'live' }));
  app.get('/health/ready', async (_request, reply) => {
    let database = false;
    let postiz: 'ok' | 'degraded' | 'dry-run' = 'degraded';
    const [storage, temporal] = await Promise.all([
      storageReady([
        { path: process.env.MEDIA_ROOT ?? './materials', writable: false },
        { path: process.env.GENERATED_ROOT ?? './generated', writable: true },
      ]),
      tcpReady(process.env.TEMPORAL_ADDRESS ?? 'localhost:7233', 7233),
    ]);
    try {
      await prisma.$queryRaw`SELECT 1`;
      database = true;
    } catch (error) {
      app.log.warn({ error }, 'Database readiness check failed');
    }
    if (process.env.POSTIZ_SUBMISSION_ENABLED !== 'true') postiz = 'dry-run';
    else {
      try {
        postiz = (await postizClient.isConnected()) ? 'ok' : 'degraded';
      } catch (error) {
        app.log.warn({ error }, 'Postiz readiness check failed');
      }
    }
    if (!database || !storage) {
      return reply.code(503).send({ status: 'not-ready', database, storage, temporal, postiz });
    }
    return {
      status: postiz === 'degraded' || !temporal ? 'degraded' : 'ready',
      database,
      storage,
      temporal,
      postiz,
    };
  });

  app.get<{ Querystring: { limit?: string } }>('/workforce/v1/updates', async (request) => {
    const requestedLimit = Number(request.query.limit ?? 25);
    const limit = Number.isSafeInteger(requestedLimit)
      ? Math.max(1, Math.min(requestedLimit, 100))
      : 25;
    const [runs, content] = await Promise.all([
      prisma.agentRun.findMany({ orderBy: { startedAt: 'desc' }, take: limit }),
      prisma.content.findMany({ orderBy: { updatedAt: 'desc' }, take: limit }),
    ]);
    const updates: MarketingWorkforceUpdate[] = [
      ...runs.map((run) => ({
        id: `run:${run.id}`,
        type: `agent.${run.type.toLowerCase()}`,
        status: run.status,
        summary: `${run.type.replaceAll('_', ' ')} ${run.status.toLowerCase()}`,
        occurredAt: (run.completedAt ?? run.startedAt).toISOString(),
        ...(run.outputReference ? { reference: run.outputReference } : {}),
      })),
      ...content.map((item) => ({
        id: `content:${item.id}`,
        type: 'content.updated',
        status: item.status,
        summary: `${item.title ?? item.coreIdea.slice(0, 120)} — ${item.status.toLowerCase()}`,
        occurredAt: item.updatedAt.toISOString(),
        reference: `content:${item.id}`,
      })),
    ];
    updates.sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
    return {
      service: '1122-digital-marketing-agent',
      generatedAt: new Date().toISOString(),
      items: updates.slice(0, limit),
    };
  });

  app.get('/workforce/v1/tasks', async () => ({
    service: '1122-digital-marketing-agent',
    tasks: MARKETING_WORKFORCE_TASKS.map((item) => ({
      id: item.id,
      label: item.label,
      description: item.description,
      acceptsReference: item.acceptsReference,
    })),
  }));

  app.post<{
    Body: { taskId?: string; reference?: string; idempotencyKey?: string };
  }>('/workforce/v1/tasks', async (request, reply) => {
    const definition = workforceTask(request.body?.taskId ?? '');
    if (!definition) {
      return reply.code(400).send({
        error: 'taskId must be one of the predefined workforce tasks',
        allowedTaskIds: MARKETING_WORKFORCE_TASKS.map(({ id }) => id),
      });
    }
    const reference = request.body?.reference;
    if (
      reference !== undefined &&
      (!definition.acceptsReference || !validTaskReference(reference))
    ) {
      return reply.code(400).send({ error: 'reference is not valid for this task' });
    }
    const idempotencyKey = request.body?.idempotencyKey?.trim();
    if (
      idempotencyKey &&
      (idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/u.test(idempotencyKey))
    ) {
      return reply.code(400).send({ error: 'idempotencyKey is invalid' });
    }
    const workflowId = `workforce-${definition.id}-${idempotencyKey || randomUUID()}`;
    try {
      const startedWorkflowId = await startWorkflow(
        definition.workflowType,
        reference === undefined ? [] : [reference],
        workflowId,
      );
      await prisma.auditLog.create({
        data: {
          actor: '1122-ai-workforce',
          action: 'WORKFORCE_TASK_ACCEPTED',
          entityType: 'AgentRun',
          metadata: {
            taskId: definition.id,
            workflowId: startedWorkflowId,
            ...(reference === undefined ? {} : { reference }),
          },
        },
      });
      return reply.code(202).send({
        accepted: true,
        task: {
          id: definition.id,
          label: definition.label,
          description: definition.description,
        },
        workflowId: startedWorkflowId,
        ...(reference === undefined ? {} : { reference }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/already started|already exists/iu.test(message)) {
        return reply.code(200).send({
          accepted: true,
          duplicate: true,
          task: { id: definition.id, label: definition.label },
          workflowId,
        });
      }
      app.log.warn({ taskId: definition.id, error }, 'Workforce task could not start');
      return reply.code(503).send({ error: 'The predefined marketing task could not start' });
    }
  });

  app.get('/brand/1122-logo.png', async (_request, reply) => {
    return reply.type('image/png').send(createReadStream(resolve('./brand/logos/primary.png')));
  });

  app.get('/api/auth/session', async (request) => {
    const session = await authenticatedAdmin(request.headers.cookie);
    return session
      ? { authenticated: true, user: session.user }
      : { authenticated: false, user: null };
  });

  app.post<{ Body: { email?: string; password?: string } }>(
    '/api/auth/login',
    async (request, reply) => {
      const email = request.body?.email?.trim().toLowerCase() ?? '';
      const password = request.body?.password ?? '';
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ||
        password.length < 1 ||
        password.length > 200
      ) {
        return reply.code(400).send({ error: 'Enter a valid email address and password.' });
      }
      const attemptKey = `${request.ip}:${email}`;
      const allowance = loginAttempts.canAttempt(attemptKey);
      if (!allowance.allowed) {
        reply.header('retry-after', String(allowance.retryAfterSeconds ?? 900));
        return reply.code(429).send({ error: 'Too many sign-in attempts. Try again later.' });
      }
      const login = await loginAdmin(email, password);
      if (!login) {
        loginAttempts.recordFailure(attemptKey);
        return reply.code(401).send({ error: 'The email or password is incorrect.' });
      }
      loginAttempts.recordSuccess(attemptKey);
      reply.header('set-cookie', createSessionCookie(login.token, login.expiresAt));
      await prisma.auditLog.create({
        data: {
          actor: login.user.email,
          action: 'AUTH_LOGIN',
          entityType: 'AdminUser',
          entityId: login.user.id,
        },
      });
      return { authenticated: true, user: login.user };
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    await logoutAdmin(request.headers.cookie);
    reply.header('set-cookie', clearSessionCookie());
    return { authenticated: false };
  });

  app.post<{ Body: { currentPassword?: string; newPassword?: string } }>(
    '/api/auth/change-password',
    async (request, reply) => {
      const user = authenticatedUsers.get(request);
      const session = await authenticatedAdmin(request.headers.cookie);
      if (!user || !session) {
        return reply.code(401).send({ error: 'Your session has expired.', code: 'AUTH_REQUIRED' });
      }
      const result = await changeAdminPassword({
        userId: user.id,
        currentPassword: request.body?.currentPassword ?? '',
        newPassword: request.body?.newPassword ?? '',
      });
      if (!result.ok) return reply.code(400).send({ error: result.error });
      reply.header('set-cookie', createSessionCookie(result.token, result.expiresAt));
      await prisma.auditLog.create({
        data: {
          actor: result.user.email,
          action: 'AUTH_PASSWORD_CHANGED',
          entityType: 'AdminUser',
          entityId: result.user.id,
        },
      });
      return { authenticated: true, user: result.user };
    },
  );

  app.get('/api/dashboard', async () => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const [ideas, ready, awaitingApproval, submitted, published, failed, videos, targetSetting] =
      await Promise.all([
        prisma.content.count({ where: { createdAt: { gte: today } } }),
        prisma.content.count({ where: { status: 'APPROVED' } }),
        prisma.content.count({ where: { status: 'REVIEW' } }),
        prisma.postizPublication.count({ where: { status: { in: ['SUBMITTED', 'SCHEDULED'] } } }),
        prisma.postizPublication.count({ where: { status: 'PUBLISHED' } }),
        prisma.postizPublication.count({ where: { status: 'FAILED' } }),
        prisma.videoSource.count({ where: { discoveredAt: { gte: today } } }),
        prisma.setting.findUnique({
          where: { key: 'daily_content_target' },
          select: { value: true },
        }),
      ]);
    const configuredTarget = Number(targetSetting?.value);
    return {
      target: Number.isFinite(configuredTarget)
        ? Math.min(8, Math.max(1, Math.round(configuredTarget)))
        : 3,
      ideas,
      ready,
      awaitingApproval,
      submitted,
      published,
      failed,
      newVideos: videos,
    };
  });

  app.get('/api/review', async () => {
    const queue = await prisma.content.findMany({
      where: { status: { in: ['DRAFT', 'MEDIA_GENERATING', 'REVIEW', 'REJECTED', 'FAILED'] } },
      include: {
        variants: true,
        claims: { include: { sources: true } },
        reviews: { include: { feedback: true }, orderBy: { createdAt: 'desc' } },
      },
      orderBy: { updatedAt: 'asc' },
      take: 50,
    });
    const mediaIds = [
      ...new Set(
        queue.flatMap((content) => content.variants.flatMap((variant) => variant.mediaAssetIds)),
      ),
    ];
    const videoIds = [
      ...new Set(
        queue.flatMap((content) =>
          content.sourceReference?.startsWith('video:')
            ? [content.sourceReference.slice('video:'.length)]
            : [],
        ),
      ),
    ];
    const pillars = [...new Set(queue.map((content) => content.pillar))];
    const [mediaAssets, sourceVideos, recent] = await Promise.all([
      prisma.mediaAsset.findMany({ where: { id: { in: mediaIds } } }),
      prisma.videoSource.findMany({
        where: { id: { in: videoIds } },
        include: { clips: { orderBy: { totalScore: 'desc' } } },
      }),
      prisma.content.findMany({
        where: {
          pillar: { in: pillars },
          createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) },
        },
        select: {
          id: true,
          title: true,
          coreIdea: true,
          status: true,
          originalityScore: true,
          pillar: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
    ]);
    const mediaById = new Map(mediaAssets.map((asset) => [asset.id, asset]));
    const videoById = new Map(sourceVideos.map((video) => [video.id, video]));
    return queue.map((content) => {
      const contentMediaIds = content.variants.flatMap((variant) => variant.mediaAssetIds);
      const videoId = content.sourceReference?.startsWith('video:')
        ? content.sourceReference.slice('video:'.length)
        : undefined;
      return {
        ...content,
        mediaAssets: contentMediaIds.flatMap((id) => mediaById.get(id) ?? []),
        similarRecent: recent
          .filter((item) => item.id !== content.id && item.pillar === content.pillar)
          .slice(0, 5),
        sourceVideo: videoId ? (videoById.get(videoId) ?? null) : null,
      };
    });
  });

  app.get('/api/today', async () => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const plan = await prisma.dailyPlan.findUnique({
      where: { planDate: today },
      include: {
        campaign: true,
        slots: {
          include: {
            content: {
              include: {
                variants: {
                  include: {
                    publications: {
                      select: {
                        id: true,
                        status: true,
                        platform: true,
                        lastError: true,
                        lastSyncAt: true,
                      },
                    },
                  },
                },
                reviews: true,
              },
            },
          },
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!plan) return null;
    const retryableIds = plan.slots.flatMap((slot) => {
      const content = slot.content;
      if (!content) return [];
      const missingMedia = content.variants.some(
        (variant) =>
          ['IMAGE', 'CAROUSEL'].includes(variant.format) && variant.mediaAssetIds.length === 0,
      );
      return (content.status === 'FAILED' && content.variants.length === 0) || missingMedia
        ? [content.id]
        : [];
    });
    const failures = await prisma.auditLog.findMany({
      where: {
        entityType: 'Content',
        entityId: { in: retryableIds },
        action: { in: ['CONTENT_GENERATION_FAILED', 'CONTENT_IMAGE_GENERATION_FAILED'] },
      },
      select: { entityId: true, action: true, metadata: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    const failureByContentId = new Map<
      string,
      { action: string; error?: string; createdAt: Date }
    >();
    for (const failure of failures) {
      if (!failure.entityId || failureByContentId.has(failure.entityId)) continue;
      const error = errorFromMetadata(failure.metadata);
      failureByContentId.set(failure.entityId, {
        action: failure.action,
        ...(error ? { error } : {}),
        createdAt: failure.createdAt,
      });
    }
    return {
      ...plan,
      slots: plan.slots.map((slot) => {
        const content = slot.content;
        return {
          ...slot,
          content: content
            ? { ...content, failure: failureByContentId.get(content.id) ?? null }
            : null,
        };
      }),
    };
  });

  app.get('/api/research', async () =>
    prisma.researchItem.findMany({ orderBy: { retrievedAt: 'desc' }, take: 100 }),
  );

  app.get('/api/trends', async () =>
    prisma.trend.findMany({ orderBy: [{ totalScore: 'desc' }, { createdAt: 'desc' }], take: 100 }),
  );

  app.get('/api/ideas', async () =>
    prisma.content.findMany({
      include: { variants: true, dailyPlanSlots: true },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    }),
  );

  app.get<{ Params: { id: string } }>('/api/ideas/:id', async (request, reply) => {
    const content = await prisma.content.findUnique({
      where: { id: request.params.id },
      include: {
        variants: true,
        dailyPlanSlots: true,
        claims: { include: { sources: true } },
        reviews: {
          include: { feedback: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!content) return reply.code(404).send({ error: 'Content idea not found' });

    const mediaIds = [...new Set(content.variants.flatMap((variant) => variant.mediaAssetIds))];
    const [mediaAssets, sourceVideo] = await Promise.all([
      prisma.mediaAsset.findMany({
        where: { id: { in: mediaIds } },
        select: {
          id: true,
          kind: true,
          mimeType: true,
          width: true,
          height: true,
          durationMs: true,
          isOriginal: true,
          createdAt: true,
        },
      }),
      content.sourceReference?.startsWith('video:')
        ? prisma.videoSource.findUnique({
            where: { id: content.sourceReference.slice('video:'.length) },
            select: {
              id: true,
              originalFilename: true,
              durationMs: true,
              width: true,
              height: true,
              language: true,
              summary: true,
              clips: {
                select: {
                  id: true,
                  startMs: true,
                  endMs: true,
                  transcript: true,
                  hook: true,
                  totalScore: true,
                  status: true,
                },
                orderBy: { totalScore: 'desc' },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    return { ...content, mediaAssets, sourceVideo };
  });

  app.get<{ Params: { id: string } }>('/api/media/:id', async (request, reply) => {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        request.params.id,
      )
    ) {
      return reply.code(404).send({ error: 'Media asset not found' });
    }
    const asset = await prisma.mediaAsset.findUnique({ where: { id: request.params.id } });
    if (!asset) return reply.code(404).send({ error: 'Media asset not found' });

    const mediaPath = resolveAccessibleMediaPath(asset.path);
    if (!mediaPath) return reply.code(403).send({ error: 'Media asset path is not accessible' });
    try {
      const info = await stat(mediaPath);
      if (!info.isFile()) return reply.code(404).send({ error: 'Media file not found' });
      return reply
        .type(asset.mimeType)
        .header('Content-Length', String(info.size))
        .header('Cache-Control', 'private, max-age=300')
        .send(createReadStream(mediaPath));
    } catch {
      return reply.code(404).send({ error: 'Media file not found' });
    }
  });

  app.get('/api/videos', async () =>
    prisma.videoSource.findMany({
      include: { clips: { orderBy: { totalScore: 'desc' } } },
      orderBy: { discoveredAt: 'desc' },
      take: 100,
    }),
  );

  app.get<{ Params: { id: string } }>('/api/videos/:id/media', async (request, reply) => {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        request.params.id,
      )
    ) {
      return reply.code(404).send({ error: 'Video was not found' });
    }
    const source = await prisma.videoSource.findUnique({
      where: { id: request.params.id },
      select: { originalPath: true, originalFilename: true },
    });
    if (!source) return reply.code(404).send({ error: 'Video was not found' });

    const videoPath = resolveAccessibleMediaPath(source.originalPath);
    if (!videoPath) return reply.code(403).send({ error: 'Video path is not accessible' });
    try {
      const info = await stat(videoPath);
      if (!info.isFile()) return reply.code(404).send({ error: 'Video file was not found' });

      const range = parseByteRange(request.headers.range, info.size);
      reply.header('Accept-Ranges', 'bytes').header('Cache-Control', 'private, max-age=300');
      if (range === 'invalid') {
        return reply
          .code(416)
          .type('application/json')
          .header('Content-Range', `bytes */${info.size}`)
          .send({ error: 'Requested video range is not satisfiable' });
      }
      reply.type(videoMimeType(source.originalFilename));
      if (range) {
        return reply
          .code(206)
          .header('Content-Range', `bytes ${range.start}-${range.end}/${info.size}`)
          .header('Content-Length', String(range.end - range.start + 1))
          .send(createReadStream(videoPath, range));
      }
      return reply.header('Content-Length', String(info.size)).send(createReadStream(videoPath));
    } catch {
      return reply.code(404).send({ error: 'Video file was not found' });
    }
  });

  app.get('/api/video-inbox', async () => {
    const rows = await prisma.videoInboxObservation.findMany({
      orderBy: { lastSeenAt: 'desc' },
      take: 100,
    });
    return rows.map((row) => ({
      ...row,
      size: row.size.toString(),
      mtimeMs: row.mtimeMs.toString(),
    }));
  });

  app.post('/api/video-inbox/upload', async (request, reply) => {
    const encodedFilename = request.headers['x-file-name'];
    if (typeof encodedFilename !== 'string' || !encodedFilename.trim()) {
      return reply.code(400).send({ error: 'The original video filename is required' });
    }
    let originalFilename: string;
    try {
      originalFilename = decodeURIComponent(encodedFilename);
    } catch {
      return reply.code(400).send({ error: 'The video filename is invalid' });
    }
    const mimeType =
      String(request.headers['content-type'] ?? '')
        .split(';', 1)[0]
        ?.trim()
        .toLowerCase() ?? '';
    const declaredHeader = request.headers['x-file-size'] ?? request.headers['content-length'];
    const declaredBytes = Number(declaredHeader);
    if (!Number.isFinite(declaredBytes) || declaredBytes < 0) {
      return reply.code(400).send({ error: 'The video file size is required' });
    }
    const maxBytes = Number(process.env.VIDEO_UPLOAD_MAX_BYTES ?? 2_147_483_648);
    try {
      const upload = await storeVideoUpload({
        stream: request.body as Readable,
        inboxPath: resolve(process.env.MEDIA_ROOT ?? './materials', 'videos/inbox'),
        originalFilename,
        mimeType,
        maxBytes,
        declaredBytes,
      });
      let workflowId: string | null = null;
      let workflowWarning: string | null = null;
      try {
        workflowId = await startWorkflow(
          'videoIngestionWorkflow',
          [`upload:${upload.filename}`],
          `video-upload-${randomUUID()}`,
        );
      } catch (error) {
        workflowWarning = 'The upload is queued in the watched inbox and will use the next scan';
        app.log.warn({ error, filename: upload.filename }, 'Immediate video scan could not start');
      }
      await prisma.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'VIDEO_UPLOAD_QUEUED',
          entityType: 'VideoSource',
          metadata: {
            filename: upload.filename,
            originalFilename: upload.originalFilename,
            path: upload.path,
            sha256: upload.sha256,
            size: upload.size,
            mimeType: upload.mimeType,
            workflowId,
          },
        },
      });
      return reply.code(202).send({
        queued: true,
        filename: upload.filename,
        originalFilename: upload.originalFilename,
        sha256: upload.sha256,
        size: upload.size,
        workflowId,
        warning: workflowWarning,
      });
    } catch (error) {
      if (error instanceof VideoUploadError) {
        return reply.code(error.status).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get('/api/campaigns', async () =>
    prisma.campaign.findMany({
      where: { status: { not: 'DELETED' } },
      include: { _count: { select: { dailyPlans: true } } },
      orderBy: [{ startsAt: 'desc' }, { name: 'asc' }],
    }),
  );

  app.get<{ Params: { id: string } }>('/api/campaigns/:id', async (request, reply) => {
    const campaign = await prisma.campaign.findFirst({
      where: { id: request.params.id, status: { not: 'DELETED' } },
      include: {
        _count: { select: { dailyPlans: true } },
        dailyPlans: {
          select: {
            id: true,
            planDate: true,
            status: true,
            _count: { select: { slots: true } },
          },
          orderBy: { planDate: 'desc' },
          take: 50,
        },
      },
    });
    if (!campaign) return reply.code(404).send({ error: 'Campaign was not found' });
    return campaign;
  });

  app.get<{ Querystring: { q?: string } }>('/api/memory', async (request) => {
    const query = request.query.q?.trim();
    return prisma.content.findMany({
      ...(query
        ? {
            where: {
              OR: [
                { coreIdea: { contains: query, mode: 'insensitive' } },
                { title: { contains: query, mode: 'insensitive' } },
                { variants: { some: { caption: { contains: query, mode: 'insensitive' } } } },
              ],
            },
          }
        : {}),
      include: { variants: true, reviews: { include: { feedback: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  });

  app.get<{
    Querystring: { sourcePage?: string; generatedPage?: string; pageSize?: string; q?: string };
  }>('/api/workshop', async (request) => {
    const pageSize = Math.min(25, Math.max(5, Number(request.query.pageSize ?? 10) || 10));
    const sourcePage = Math.max(1, Number(request.query.sourcePage ?? 1) || 1);
    const generatedPage = Math.max(1, Number(request.query.generatedPage ?? 1) || 1);
    const query = request.query.q?.trim().slice(0, 200);
    const sourceWhere: Prisma.ContentWhereInput = {
      AND: [
        {
          OR: [
            { sourceReference: null },
            { sourceReference: { not: { startsWith: 'workshop:' } } },
          ],
        },
      ],
      variants: { some: {} },
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: 'insensitive' } },
              { coreIdea: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const generatedWhere: Prisma.ContentWhereInput = {
      sourceReference: { startsWith: 'workshop:' },
    };
    const [sourceTotal, sources, generatedTotal, generated] = await Promise.all([
      prisma.content.count({ where: sourceWhere }),
      prisma.content.findMany({
        where: sourceWhere,
        select: {
          id: true,
          title: true,
          coreIdea: true,
          pillar: true,
          status: true,
          updatedAt: true,
          variants: {
            select: {
              id: true,
              platform: true,
              caption: true,
              publications: {
                where: { status: { not: 'FAILED' } },
                select: { platform: true },
              },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (sourcePage - 1) * pageSize,
        take: pageSize,
      }),
      prisma.content.count({ where: generatedWhere }),
      prisma.content.findMany({
        where: generatedWhere,
        include: { variants: true },
        orderBy: { createdAt: 'desc' },
        skip: (generatedPage - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      platforms,
      sources: {
        items: sources.map((source) => ({
          ...source,
          submittedPlatforms: [
            ...new Set(
              source.variants.flatMap((variant) =>
                variant.publications.map((publication) => publication.platform),
              ),
            ),
          ],
        })),
        page: sourcePage,
        pageSize,
        total: sourceTotal,
        pageCount: Math.max(1, Math.ceil(sourceTotal / pageSize)),
      },
      generated: {
        items: generated,
        page: generatedPage,
        pageSize,
        total: generatedTotal,
        pageCount: Math.max(1, Math.ceil(generatedTotal / pageSize)),
      },
    };
  });

  app.post<{ Body: { sourceContentId?: string; platform?: Platform } }>(
    '/api/workshop/generate',
    async (request, reply) => {
      const sourceContentId = request.body?.sourceContentId ?? '';
      const platform = request.body?.platform;
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(sourceContentId)) {
        return reply.code(400).send({ error: 'Select a valid source post' });
      }
      if (!platform || !platforms.includes(platform)) {
        return reply.code(400).send({ error: 'Select a valid target channel' });
      }
      const source = await prisma.content.findFirst({
        where: {
          id: sourceContentId,
          OR: [
            { sourceReference: null },
            { sourceReference: { not: { startsWith: 'workshop:' } } },
          ],
          variants: { some: {} },
        },
        include: {
          variants: {
            include: { publications: { where: { status: { not: 'FAILED' } } } },
          },
        },
      });
      if (!source) return reply.code(404).send({ error: 'The source post was not found' });
      const submittedPlatforms = new Set(
        source.variants.flatMap((variant) =>
          variant.publications.map((publication) => publication.platform),
        ),
      );
      if (submittedPlatforms.has(platform)) {
        return reply.code(409).send({
          error: `This post has already been submitted to ${platform.toLowerCase()}`,
        });
      }

      const sourceCopy = source.variants
        .map((variant) => variant.caption)
        .filter((caption): caption is string => Boolean(caption))
        .join('\n\n');
      const contentId = randomUUID();
      const created = await prisma.$transaction(async (tx) => {
        const content = await tx.content.create({
          data: {
            id: contentId,
            contentType: 'IMAGE',
            coverMode: 'GENERATED',
            pillar: source.pillar,
            objective: `Adapt source content ${source.id} into a native ${platform} post for manual use. Preserve its meaning and supported claims; do not present it as a cross-post.`,
            sourceType: 'ORIGINAL',
            targetPlatforms: [platform],
            sourceReference: `workshop:${source.id}`,
            coreIdea: [source.coreIdea, sourceCopy].filter(Boolean).join('\n\n').slice(0, 8_000),
            status: 'IDEA',
          },
        });
        await tx.auditLog.create({
          data: {
            actor: actor(request.headers),
            action: 'WORKSHOP_ADAPTATION_REQUESTED',
            entityType: 'Content',
            entityId: content.id,
            after: { status: content.status },
            metadata: { sourceContentId: source.id, platform, delivery: 'MANUAL_COPY_PASTE' },
          },
        });
        return content;
      });
      try {
        const workflowId = await startWorkflow(
          'onDemandPostWorkflow',
          [contentId],
          `workshop-${contentId}`,
        );
        return reply.code(202).send({ contentId, content: created, workflowId });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await prisma.auditLog.create({
          data: {
            actor: 'marketing-api',
            action: 'WORKSHOP_WORKFLOW_START_FAILED',
            entityType: 'Content',
            entityId: contentId,
            metadata: { error: message.slice(0, 1_000) },
          },
        });
        return reply.code(503).send({
          error: 'The adaptation was saved, but the generation workflow could not start',
          contentId,
        });
      }
    },
  );

  app.get('/api/insights', async () => {
    const now = new Date();
    const since = new Date(now.getTime() - 90 * 86_400_000);
    const [insights, publications] = await Promise.all([
      prisma.marketingInsight.findMany({ orderBy: { validFrom: 'desc' }, take: 100 }),
      prisma.postizPublication.findMany({
        where: { status: 'PUBLISHED', publishedAt: { gte: since } },
        select: {
          id: true,
          platform: true,
          publishedAt: true,
          variant: {
            select: {
              format: true,
              title: true,
              caption: true,
              content: { select: { title: true, coreIdea: true, pillar: true } },
            },
          },
          metrics: {
            select: {
              capturedAt: true,
              impressions: true,
              reach: true,
              views: true,
              likes: true,
              comments: true,
              shares: true,
              saves: true,
              clicks: true,
              completionRate: true,
            },
            orderBy: { capturedAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { publishedAt: 'desc' },
        take: 1_000,
      }),
    ]);
    const dashboard = buildPerformanceDashboard(
      publications.flatMap((publication) => {
        if (!publication.publishedAt) return [];
        const snapshot = publication.metrics[0];
        return [
          {
            id: publication.id,
            title:
              publication.variant.title ??
              publication.variant.content.title ??
              publication.variant.caption?.split(/\n/u)[0] ??
              publication.variant.content.coreIdea,
            platform: publication.platform,
            format: publication.variant.format,
            pillar: publication.variant.content.pillar,
            publishedAt: publication.publishedAt,
            ...(snapshot
              ? {
                  capturedAt: snapshot.capturedAt,
                  metrics: {
                    impressions: snapshot.impressions,
                    reach: snapshot.reach,
                    views: snapshot.views,
                    likes: snapshot.likes,
                    comments: snapshot.comments,
                    shares: snapshot.shares,
                    saves: snapshot.saves,
                    clicks: snapshot.clicks,
                    completionRate: snapshot.completionRate,
                  },
                }
              : {}),
          },
        ];
      }),
      now,
    );
    return { insights, ...dashboard };
  });

  app.get('/api/agent-runs', async () =>
    prisma.agentRun.findMany({ orderBy: { startedAt: 'desc' }, take: 100 }),
  );

  app.get('/api/settings', async () =>
    prisma.setting.findMany({
      where: {
        key: {
          in: [
            'approval_mode',
            'daily_content_target',
            'quality_thresholds',
            'research_sources',
            'publishing_preferences',
            'content_pillars',
            'content_channels',
          ],
        },
      },
      orderBy: { key: 'asc' },
    }),
  );

  app.get('/api/settings/capabilities', async () => {
    const storedApprovalMode = await prisma.setting.findUnique({
      where: { key: 'approval_mode' },
      select: { value: true },
    });
    return {
      canDisableManualApproval: true,
      approvalMode: storedApprovalMode?.value === 'AUTO_SAFE' ? 'AUTO_SAFE' : 'MANUAL',
      reason:
        'Turn this on to require approval before submission, or off to submit low-risk content automatically after every quality gate passes. High-risk content always requires review.',
    };
  });

  app.get('/api/settings/channels/status', async () => {
    try {
      const integrations = await postizReadClient.getIntegrations();
      return platforms.map((platform) => {
        const identifiers = postizChannelIdentifiers[platform];
        const matches = integrations.filter(
          (integration) => !integration.disabled && identifiers.includes(integration.identifier),
        );
        return {
          platform,
          reachable: true,
          connected: matches.length > 0,
          integrationCount: matches.length,
        };
      });
    } catch {
      return platforms.map((platform) => ({
        platform,
        reachable: false,
        connected: false,
        integrationCount: 0,
      }));
    }
  });

  app.get('/api/codex/status', async () => codexRuntime.status());

  app.get<{ Querystring: { limit?: string } }>('/api/codex/logs', async (request) => {
    const limit = Number(request.query.limit ?? 20);
    return codexRuntime.logs(Number.isFinite(limit) ? limit : 20);
  });

  app.post('/api/codex/login', async (_request, reply) => {
    return reply.code(202).send({ login: codexRuntime.startLogin() });
  });

  app.post('/api/codex/logout', async (_request, reply) => {
    await codexRuntime.logout();
    return reply.code(204).send();
  });

  app.post<{
    Body: {
      coreIdea?: string;
      objective?: string;
      pillar?: string;
      coverMode?: 'NONE' | 'GENERATED';
      targetPlatforms?: Platform[];
      publicationIntent?: 'REVIEW' | 'IMMEDIATE_AFTER_APPROVAL';
    };
  }>('/api/content/on-demand', async (request, reply) => {
    const coreIdea = request.body?.coreIdea?.trim() ?? '';
    const objective = request.body?.objective?.trim() || 'Create a meaningful 1122 post on demand';
    const pillar = await onDemandPillar(request.body?.pillar);
    const coverMode = request.body?.coverMode ?? 'NONE';
    if (coreIdea.length < 40 || coreIdea.length > 2_000) {
      return reply.code(400).send({ error: 'Core idea must be between 40 and 2,000 characters' });
    }
    if (objective.length > 500) {
      return reply.code(400).send({ error: 'Objective must be 500 characters or fewer' });
    }
    if (!pillar) return reply.code(400).send({ error: 'A valid content pillar is required' });
    if (!['NONE', 'GENERATED'].includes(coverMode)) {
      return reply.code(400).send({ error: 'Cover mode must be NONE or GENERATED' });
    }

    const channelSetting = await prisma.setting.findUnique({ where: { key: 'content_channels' } });
    const configuredPlatforms = targetPlatformsForSource(channelSetting?.value, 'ORIGINAL');
    const requestedPlatforms = request.body?.targetPlatforms;
    if (
      requestedPlatforms !== undefined &&
      (!Array.isArray(requestedPlatforms) ||
        requestedPlatforms.length === 0 ||
        requestedPlatforms.some(
          (platform, index) =>
            !platforms.includes(platform) ||
            !configuredPlatforms.includes(platform) ||
            requestedPlatforms.indexOf(platform) !== index,
        ))
    ) {
      return reply.code(400).send({ error: 'Select one or more configured standard channels' });
    }
    const targetPlatforms =
      requestedPlatforms ??
      (coverMode === 'NONE'
        ? configuredPlatforms.filter((platform) => platform !== 'INSTAGRAM')
        : configuredPlatforms);
    if (coverMode === 'NONE' && targetPlatforms.includes('INSTAGRAM')) {
      return reply.code(400).send({ error: 'Instagram requires a generated cover image' });
    }
    if (!targetPlatforms.length) {
      return reply.code(400).send({
        error: 'No-cover posts need at least one configured channel that supports text-only posts',
      });
    }

    const contentId = randomUUID();
    const created = await prisma.$transaction(async (tx) => {
      const content = await tx.content.create({
        data: {
          id: contentId,
          contentType: coverMode === 'GENERATED' ? 'IMAGE' : 'TEXT',
          coverMode,
          pillar,
          objective,
          sourceType: 'ORIGINAL',
          targetPlatforms,
          sourceReference: `on-demand:${contentId}`,
          coreIdea,
          status: 'IDEA',
        },
      });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'ON_DEMAND_CONTENT_REQUESTED',
          entityType: 'Content',
          entityId: content.id,
          after: { status: content.status },
          metadata: {
            pillar,
            objective,
            coverMode,
            targetPlatforms,
            excludedPlatforms: configuredPlatforms.filter(
              (platform) => !targetPlatforms.includes(platform),
            ),
            publicationIntent: request.body?.publicationIntent ?? 'REVIEW',
          },
        },
      });
      return content;
    });

    try {
      const workflowId = await startWorkflow(
        'onDemandPostWorkflow',
        [contentId],
        `on-demand-${contentId}`,
      );
      return reply.code(202).send({ contentId, content: created, workflowId });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await prisma.auditLog.create({
        data: {
          actor: 'marketing-api',
          action: 'ON_DEMAND_WORKFLOW_START_FAILED',
          entityType: 'Content',
          entityId: contentId,
          metadata: { error: message.slice(0, 1_000) },
        },
      });
      return reply.code(503).send({
        error: 'The content request was saved, but the generation workflow could not start',
        contentId,
      });
    }
  });

  app.get('/api/live-posting/options', async () => {
    const [pillarSetting, channelSetting, approvalSetting, postizState] = await Promise.all([
      prisma.setting.findUnique({ where: { key: 'content_pillars' }, select: { value: true } }),
      prisma.setting.findUnique({ where: { key: 'content_channels' }, select: { value: true } }),
      prisma.setting.findUnique({ where: { key: 'approval_mode' }, select: { value: true } }),
      (async () => {
        if (!process.env.POSTIZ_URL || !process.env.POSTIZ_API_KEY) {
          return {
            connected: false,
            integrations: [] as Array<{ id: string; name: string; identifier: string }>,
          };
        }
        try {
          const connected = await postizReadClient.isConnected();
          const integrations = connected
            ? (await postizReadClient.getIntegrations())
                .filter((item) => !item.disabled)
                .map(({ id, name, identifier }) => ({ id, name, identifier }))
            : [];
          return { connected, integrations };
        } catch {
          return {
            connected: false,
            integrations: [] as Array<{ id: string; name: string; identifier: string }>,
          };
        }
      })(),
    ]);
    const configuredPlatforms = targetPlatformsForSource(channelSetting?.value, 'ORIGINAL');
    return {
      pillars: pillarSetting?.value ?? null,
      platforms: configuredPlatforms,
      approvalMode: approvalSetting?.value === 'AUTO_SAFE' ? 'AUTO_SAFE' : 'MANUAL',
      submissionEnabled: process.env.POSTIZ_SUBMISSION_ENABLED === 'true',
      postizConnected: postizState.connected,
      integrations: postizState.integrations,
      flow: ['GENERATE', 'VALIDATE', 'HUMAN_APPROVAL', 'POSTIZ_NOW'],
    };
  });

  app.get<{ Params: { id: string } }>(
    '/api/content/:id/publication-readiness',
    async (request, reply) => {
      const readiness = await publicationReadiness(request.params.id);
      if (!readiness) return reply.code(404).send({ error: 'Content was not found' });
      return readiness;
    },
  );

  app.patch<{
    Params: { id: string };
    Body: { scheduledAt?: string | null };
  }>('/api/content/:id/schedule', async (request, reply) => {
    const content = await prisma.content.findUnique({
      where: { id: request.params.id },
      include: { variants: { include: { publications: { select: { id: true } } } } },
    });
    if (!content) return reply.code(404).send({ error: 'Content was not found' });
    if (!['REVIEW', 'APPROVED', 'POSTIZ_PENDING'].includes(content.status)) {
      return reply.code(409).send({ error: 'Only reviewed or approved content can be scheduled' });
    }
    const requested = request.body?.scheduledAt;
    const base = requested ? new Date(requested) : undefined;
    if (base && (!Number.isFinite(base.getTime()) || base.getTime() <= Date.now() + 10 * 60_000)) {
      return reply
        .code(400)
        .send({ error: 'Scheduled time must be at least 10 minutes in the future' });
    }
    const updates = content.variants.map((variant) => ({
      id: variant.id,
      platform: variant.platform,
      scheduledAt: base ? schedulePlatformVariant(base, variant.platform) : undefined,
    }));
    if (base && updates.some((update) => !update.scheduledAt)) {
      return reply.code(400).send({ error: 'Scheduled time is too close to the current time' });
    }
    await prisma.$transaction(async (tx) => {
      for (const update of updates) {
        await tx.contentVariant.update({
          where: { id: update.id },
          data: { scheduledAt: update.scheduledAt ?? null },
        });
        await tx.postizPublication.updateMany({
          where: { variantId: update.id, status: 'PENDING' },
          data: { scheduledAt: update.scheduledAt ?? null },
        });
      }
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: base ? 'CONTENT_SCHEDULE_CONFIGURED' : 'CONTENT_SCHEDULE_CLEARED',
          entityType: 'Content',
          entityId: content.id,
          before: {
            variants: content.variants.map((variant) => ({
              id: variant.id,
              platform: variant.platform,
              scheduledAt: variant.scheduledAt,
            })),
          },
          after: {
            variants: updates.map((update) => ({
              id: update.id,
              platform: update.platform,
              scheduledAt: update.scheduledAt ?? null,
            })),
          },
        },
      });
    });
    return { contentId: content.id, variants: updates };
  });

  app.post<{ Params: { id: string } }>('/api/content/:id/approve', async (request, reply) => {
    try {
      return await approvals.approve(request.params.id, actor(request.headers), true);
    } catch (error) {
      return approvalError(error, reply);
    }
  });

  app.post<{
    Params: { id: string };
    Body: { confirmation?: string; reason?: string };
  }>('/api/content/:id/force-approve', async (request, reply) => {
    if (request.body?.confirmation !== 'FORCE APPROVE') {
      return reply.code(400).send({ error: 'Type FORCE APPROVE to confirm the override' });
    }
    try {
      const result = await forceApproveContent(
        request.params.id,
        actor(request.headers),
        request.body.reason,
      );
      if (!result) return reply.code(404).send({ error: 'Content was not found' });
      return result;
    } catch (error) {
      return approvalError(error, reply);
    }
  });

  app.post<{
    Params: { id: string };
    Body: { reason?: string; note?: string };
  }>('/api/content/:id/reject', async (request, reply) => {
    if (
      !request.body ||
      !editorialFeedbackReasons.includes(request.body.reason as EditorialFeedbackReason)
    ) {
      return reply.code(400).send({ error: 'A valid rejection reason is required' });
    }
    try {
      return await approvals.reject(
        request.params.id,
        actor(request.headers),
        request.body.reason as EditorialFeedbackReason,
        request.body.note,
      );
    } catch (error) {
      return approvalError(error, reply);
    }
  });

  app.patch<{ Params: { id: string }; Body: ContentEdit }>(
    '/api/content/:id',
    async (request, reply) => {
      try {
        return await approvals.edit(request.params.id, actor(request.headers), request.body ?? {});
      } catch (error) {
        return approvalError(error, reply);
      }
    },
  );

  app.post<{ Params: { id: string } }>('/api/content/:id/regenerate', async (request, reply) => {
    const contentId = request.params.id;
    const requestedBy = actor(request.headers);
    try {
      await approvals.regenerate(contentId, requestedBy);
    } catch (error) {
      return approvalError(error, reply);
    }
    try {
      const workflowId = await startWorkflow(
        'onDemandPostWorkflow',
        [contentId],
        `content-regenerate-${contentId}-${randomUUID()}`,
      );
      await prisma.auditLog.create({
        data: {
          actor: requestedBy,
          action: 'CONTENT_REGENERATION_QUEUED',
          entityType: 'Content',
          entityId: contentId,
          after: { status: 'IDEA', workflowId },
        },
      });
      return reply.code(202).send({ queued: true, contentId, workflowId });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await prisma.$transaction([
        prisma.content.update({ where: { id: contentId }, data: { status: 'FAILED' } }),
        prisma.auditLog.create({
          data: {
            actor: 'marketing-api',
            action: 'CONTENT_GENERATION_FAILED',
            entityType: 'Content',
            entityId: contentId,
            metadata: {
              stage: 'REGENERATION_WORKFLOW_START',
              error: message.slice(0, 1_000),
            },
          },
        }),
      ]);
      return reply.code(503).send({
        error: 'Regeneration was prepared, but its workflow could not start',
        contentId,
      });
    }
  });

  app.post<{ Params: { id: string } }>(
    '/api/content/:id/retry-generation',
    async (request, reply) => {
      const content = await prisma.content.findUnique({
        where: { id: request.params.id },
        include: { variants: { select: { id: true } } },
      });
      if (!content) return reply.code(404).send({ error: 'Content was not found' });
      const failure = await prisma.auditLog.findFirst({
        where: {
          entityType: 'Content',
          entityId: content.id,
          action: 'CONTENT_GENERATION_FAILED',
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (content.status !== 'FAILED' || content.variants.length > 0 || !failure) {
        return reply.code(409).send({ error: 'Content has no retryable generation failure' });
      }
      try {
        const workflowId = await startWorkflow(
          'onDemandPostWorkflow',
          [content.id],
          `content-retry-${content.id}-${randomUUID()}`,
        );
        await prisma.auditLog.create({
          data: {
            actor: actor(request.headers),
            action: 'CONTENT_GENERATION_RETRY_REQUESTED',
            entityType: 'Content',
            entityId: content.id,
            before: { status: content.status, failedAt: failure.createdAt },
            after: { status: content.status, workflowId },
          },
        });
        return reply.code(202).send({ queued: true, contentId: content.id, workflowId });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await prisma.auditLog.create({
          data: {
            actor: 'marketing-api',
            action: 'CONTENT_GENERATION_RETRY_START_FAILED',
            entityType: 'Content',
            entityId: content.id,
            metadata: { error: message.slice(0, 1_000) },
          },
        });
        return reply.code(503).send({
          error: 'The generation retry was requested, but its workflow could not start',
          contentId: content.id,
        });
      }
    },
  );

  app.post<{ Params: { id: string } }>('/api/content/:id/retry-media', async (request, reply) => {
    const content = await prisma.content.findUnique({
      where: { id: request.params.id },
      include: { variants: { include: { publications: { select: { id: true } } } } },
    });
    if (!content) return reply.code(404).send({ error: 'Content was not found' });
    const hasMissingMedia = content.variants.some(
      (variant) =>
        ['IMAGE', 'CAROUSEL'].includes(variant.format) && variant.mediaAssetIds.length === 0,
    );
    const failure = await prisma.auditLog.findFirst({
      where: {
        entityType: 'Content',
        entityId: content.id,
        action: 'CONTENT_IMAGE_GENERATION_FAILED',
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (!hasMissingMedia || !failure || !['DRAFT', 'MEDIA_GENERATING'].includes(content.status)) {
      return reply.code(409).send({ error: 'Content has no retryable media failure' });
    }
    const workflowId = await startWorkflow(
      'imageGenerationWorkflow',
      [`content:${content.id}`],
      `media-retry-${content.id}-${randomUUID()}`,
    );
    await prisma.auditLog.create({
      data: {
        actor: actor(request.headers),
        action: 'CONTENT_IMAGE_RETRY_REQUESTED',
        entityType: 'Content',
        entityId: content.id,
        before: { status: content.status, failedAt: failure.createdAt },
        after: { status: content.status, workflowId },
      },
    });
    return reply.code(202).send({ queued: true, contentId: content.id, workflowId });
  });

  app.put<{
    Params: { id: string; variantId: string };
    Body: {
      visualDirection?: unknown;
      decision?: 'KEEP' | 'REFINE' | 'REPLACE';
      rationale?: string;
    };
  }>('/api/content/:id/variants/:variantId/visual-direction', async (request, reply) => {
    const direction = validatedVisualDirection(request.body?.visualDirection);
    const decision = request.body?.decision;
    const rationale = request.body?.rationale?.trim();
    if (!direction) return reply.code(400).send({ error: 'Visual Direction is incomplete or invalid' });
    if (!['KEEP', 'REFINE', 'REPLACE'].includes(decision ?? '')) {
      return reply.code(400).send({ error: 'Decision must be KEEP, REFINE, or REPLACE' });
    }
    const validatedDecision = decision as 'KEEP' | 'REFINE' | 'REPLACE';
    if (!rationale || rationale.length > 2_000) {
      return reply.code(400).send({ error: 'Decision rationale must contain 1 to 2,000 characters' });
    }
    const variant = await prisma.contentVariant.findFirst({
      where: { id: request.params.variantId, contentId: request.params.id },
    });
    if (!variant) return reply.code(404).send({ error: 'Content variant was not found' });
    const updated = await prisma.contentVariant.update({
      where: { id: variant.id },
      data: {
        visualDirection: direction,
        visualDecision: validatedDecision,
        visualDecisionRationale: rationale,
        realMediaAvailable: direction.realMediaAvailable === true,
        generatedMediaStatus: String(direction.generatedMediaStatus),
      },
    });
    await prisma.auditLog.create({
      data: {
        actor: actor(request.headers),
        action: 'VISUAL_DIRECTION_UPDATED',
        entityType: 'ContentVariant',
        entityId: variant.id,
        before: { visualDirection: variant.visualDirection, decision: variant.visualDecision },
        after: { visualDirection: direction, decision: validatedDecision },
        metadata: { contentId: request.params.id, rationale },
      },
    });
    return updated;
  });

  app.post<{
    Params: { id: string };
    Body: { comment?: string; scope?: 'POST_ONLY' | 'GLOBAL_RULE'; variantId?: string };
  }>('/api/content/:id/regenerate-image', async (request, reply) => {
    const comment = request.body?.comment?.trim();
    const scope = request.body?.scope;
    if (!comment || comment.length > 1_000) {
      return reply.code(400).send({ error: 'Image feedback must contain 1 to 1,000 characters' });
    }
    if (!['POST_ONLY', 'GLOBAL_RULE'].includes(scope ?? '')) {
      return reply.code(400).send({ error: 'Select post-only feedback or a global image rule' });
    }
    const content = await prisma.content.findUnique({
      where: { id: request.params.id },
      include: { variants: { include: { publications: { select: { id: true } } } } },
    });
    if (!content) return reply.code(404).send({ error: 'Content was not found' });
    if (!['REVIEW', 'APPROVED'].includes(content.status)) {
      return reply.code(409).send({ error: 'Only reviewed content can regenerate its image' });
    }
    if (content.variants.some((variant) => variant.publications.length > 0)) {
      return reply.code(409).send({ error: 'Submitted content cannot regenerate its image in place' });
    }
    const imageVariants = content.variants.filter(
      (variant) =>
        ['IMAGE', 'CAROUSEL'].includes(variant.format) &&
        (!request.body?.variantId || variant.id === request.body.variantId),
    );
    if (!imageVariants.length) {
      return reply.code(409).send({ error: 'This content has no image-based variants' });
    }
    const existingSetting =
      scope === 'GLOBAL_RULE'
        ? await prisma.setting.findUnique({ where: { key: 'image_generation_rules' } })
        : null;
    const existingRules = Array.isArray(existingSetting?.value)
      ? existingSetting.value.filter((value): value is string => typeof value === 'string')
      : [];
    const nextRules = [...new Set([...existingRules, comment])];
    await prisma.$transaction(async (tx) => {
      if (scope === 'GLOBAL_RULE') {
        await tx.setting.upsert({
          where: { key: 'image_generation_rules' },
          create: { key: 'image_generation_rules', value: nextRules },
          update: { value: nextRules },
        });
      }
      for (const variant of imageVariants) {
        const currentDirection = validatedVisualDirection(variant.visualDirection);
        if (!currentDirection) throw new Error(`Variant ${variant.id} has no complete Visual Direction`);
        await tx.contentVariant.update({
          where: { id: variant.id },
          data: {
            mediaAssetIds: { set: [] },
            visualDirection: { ...currentDirection, userGuidance: comment },
            generatedMediaStatus: 'REGENERATION_QUEUED',
          },
        });
      }
      await tx.content.update({
        where: { id: content.id },
        data: { status: 'MEDIA_GENERATING', brandScore: null },
      });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'CONTENT_IMAGE_REGENERATION_REQUESTED',
          entityType: 'Content',
          entityId: content.id,
          before: {
            status: content.status,
            mediaAssetIds: imageVariants.flatMap((variant) => variant.mediaAssetIds),
          },
          after: { status: 'MEDIA_GENERATING', scope },
          metadata: { comment, scope, variantIds: imageVariants.map((variant) => variant.id) },
        },
      });
    });
    try {
      const workflowId = await startWorkflow(
        'imageGenerationWorkflow',
        [`content:${content.id}`],
        `image-regenerate-${content.id}-${randomUUID()}`,
      );
      return reply.code(202).send({ queued: true, contentId: content.id, scope, workflowId });
    } catch {
      return reply.code(503).send({
        error: 'The request was saved and will be picked up by the automatic media retry',
        queued: false,
        contentId: content.id,
      });
    }
  });

  app.post<{ Params: { id: string } }>(
    '/api/content/:id/send-to-postiz',
    async (request, reply) => {
      const content = await prisma.content.findUnique({
        where: { id: request.params.id },
        select: { status: true },
      });
      if (!content) return reply.code(404).send({ error: 'Content was not found' });
      if (content.status !== 'APPROVED' && content.status !== 'POSTIZ_PENDING') {
        return reply.code(409).send({ error: 'Content must be APPROVED or POSTIZ_PENDING' });
      }
      const readiness = await publicationReadiness(request.params.id);
      if (!readiness?.ready) {
        return reply.code(409).send({
          error: 'Content is not ready for live Postiz submission',
          readiness,
        });
      }
      const result = await postizSubmission.run(50, request.params.id);
      return reply.code(result.pending > 0 ? 202 : 200).send(result);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/content/:id/approve-and-send',
    async (request, reply) => {
      const readiness = await publicationReadiness(request.params.id);
      if (!readiness) return reply.code(404).send({ error: 'Content was not found' });
      if (!readiness.ready) {
        return reply.code(409).send({
          error: 'Content is not ready for approval and live Postiz submission',
          readiness,
        });
      }
      try {
        await approvals.approve(request.params.id, actor(request.headers), true);
      } catch (error) {
        return approvalError(error, reply);
      }
      const submission = await postizSubmission.run(50, request.params.id);
      return reply
        .code(submission.pending > 0 ? 202 : 200)
        .send({ approved: true, readiness, submission });
    },
  );

  app.post<{
    Params: { id: string };
    Body: { confirmation?: string; reason?: string };
  }>('/api/content/:id/force-approve-and-send', async (request, reply) => {
    if (request.body?.confirmation !== 'FORCE APPROVE & SUBMIT') {
      return reply.code(400).send({ error: 'Type FORCE APPROVE & SUBMIT to confirm the override' });
    }
    let approved;
    try {
      approved = await forceApproveContent(
        request.params.id,
        actor(request.headers),
        request.body.reason,
      );
    } catch (error) {
      return approvalError(error, reply);
    }
    if (!approved) return reply.code(404).send({ error: 'Content was not found' });
    const submission = await postizSubmission.run(50, request.params.id);
    await prisma.auditLog.create({
      data: {
        actor: actor(request.headers),
        action: 'CONTENT_FORCE_SUBMISSION_REQUESTED',
        entityType: 'Content',
        entityId: request.params.id,
        metadata: {
          considered: submission.considered,
          submitted: submission.submitted,
          scheduled: submission.scheduled,
          pending: submission.pending,
          failed: submission.failed,
          skipped: submission.skipped,
        },
      },
    });
    return reply
      .code(submission.pending > 0 ? 202 : 200)
      .send({ approved: true, forced: true, submission });
  });

  app.post<{ Params: { id: string } }>('/api/content/:id/retry-postiz', async (request, reply) => {
    const content = await prisma.content.findUnique({
      where: { id: request.params.id },
      include: { variants: { include: { publications: true } } },
    });
    if (!content) return reply.code(404).send({ error: 'Content was not found' });
    const failed = content.variants.flatMap((variant) =>
      variant.publications.filter((publication) => publication.status === 'FAILED'),
    );
    if (content.status !== 'FAILED' || failed.length === 0) {
      return reply.code(409).send({ error: 'Content has no failed Postiz publication' });
    }
    await prisma.$transaction(async (tx) => {
      await tx.postizPublication.updateMany({
        where: { id: { in: failed.map((publication) => publication.id) } },
        data: { status: 'PENDING', lastError: null },
      });
      await tx.content.update({
        where: { id: content.id },
        data: { status: 'POSTIZ_PENDING' },
      });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'POSTIZ_RETRY_REQUESTED',
          entityType: 'Content',
          entityId: content.id,
          before: { status: content.status },
          after: { status: 'POSTIZ_PENDING' },
        },
      });
    });
    const result = await postizSubmission.run(50, content.id);
    return reply.code(result.pending > 0 ? 202 : 200).send(result);
  });

  app.post<{
    Body: {
      name?: string;
      objective?: string;
      priority?: string;
      startsAt?: string;
      endsAt?: string;
      audience?: string[];
      callToAction?: string;
      postsPerDay?: number;
      postingTimes?: string[];
      status?: string;
    };
  }>('/api/campaigns', async (request, reply) => {
    let values: CampaignValues;
    try {
      values = validateCampaignValues((request.body ?? {}) as Record<string, unknown>);
    } catch (error) {
      if (error instanceof CampaignValidationError) {
        return reply.code(400).send({ error: error.message });
      }
      throw error;
    }
    return prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.create({
        data: values,
      });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'CAMPAIGN_CREATED',
          entityType: 'Campaign',
          entityId: campaign.id,
          after: campaignAuditSnapshot(campaign),
        },
      });
      return campaign;
    });
  });

  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      objective?: string;
      priority?: string;
      startsAt?: string;
      endsAt?: string;
      audience?: string[];
      callToAction?: string;
      postsPerDay?: number;
      postingTimes?: string[];
      status?: string;
    };
  }>('/api/campaigns/:id', async (request, reply) => {
    const before = await prisma.campaign.findFirst({
      where: { id: request.params.id, status: { not: 'DELETED' } },
    });
    if (!before) return reply.code(404).send({ error: 'Campaign was not found' });
    let values: CampaignValues;
    try {
      values = validateCampaignValues(request.body ?? {}, {
        name: before.name,
        objective: before.objective,
        priority: before.priority as CampaignValues['priority'],
        startsAt: before.startsAt,
        endsAt: before.endsAt,
        audience: before.audience,
        callToAction: before.callToAction,
        postsPerDay: before.postsPerDay,
        postingTimes: before.postingTimes,
        status: before.status as CampaignValues['status'],
      });
    } catch (error) {
      if (error instanceof CampaignValidationError) {
        return reply.code(400).send({ error: error.message });
      }
      throw error;
    }
    const updated = await prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.update({
        where: { id: before.id },
        data: values,
      });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'CAMPAIGN_UPDATED',
          entityType: 'Campaign',
          entityId: campaign.id,
          before: campaignAuditSnapshot(before),
          after: campaignAuditSnapshot(campaign),
        },
      });
      return campaign;
    });
    const now = new Date();
    const shouldRunNow =
      updated.status === 'ACTIVE' &&
      updated.startsAt <= now &&
      updated.endsAt >= now &&
      (before.status !== 'ACTIVE' || before.startsAt.getTime() !== updated.startsAt.getTime());
    if (!shouldRunNow) return updated;
    const workflowId = await startWorkflow(
      'campaignActivationWorkflow',
      [],
      `campaign-activation-${updated.id}-${randomUUID()}`,
    );
    await prisma.auditLog.create({
      data: {
        actor: 'marketing-api',
        action: 'CAMPAIGN_ACTIVATION_WORKFLOW_STARTED',
        entityType: 'Campaign',
        entityId: updated.id,
        metadata: { workflowId },
      },
    });
    return { ...updated, workflowId };
  });

  app.post<{ Params: { id: string } }>('/api/campaigns/:id/run-now', async (request, reply) => {
    const campaign = await prisma.campaign.findFirst({
      where: { id: request.params.id, status: 'ACTIVE' },
      select: { id: true, name: true },
    });
    if (!campaign) {
      return reply.code(409).send({ error: 'Only an active campaign can be run now' });
    }
    const workflowId = await startWorkflow(
      'campaignActivationWorkflow',
      [],
      `campaign-run-${campaign.id}-${randomUUID()}`,
    );
    await prisma.auditLog.create({
      data: {
        actor: actor(request.headers),
        action: 'CAMPAIGN_RUN_REQUESTED',
        entityType: 'Campaign',
        entityId: campaign.id,
        metadata: { workflowId },
      },
    });
    return reply.code(202).send({ queued: true, campaignId: campaign.id, workflowId });
  });

  app.delete<{ Params: { id: string } }>('/api/campaigns/:id', async (request, reply) => {
    const before = await prisma.campaign.findFirst({
      where: { id: request.params.id, status: { not: 'DELETED' } },
      include: { _count: { select: { dailyPlans: true } } },
    });
    if (!before) return reply.code(404).send({ error: 'Campaign was not found' });
    await prisma.$transaction(async (tx) => {
      await tx.campaign.update({ where: { id: before.id }, data: { status: 'DELETED' } });
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: 'CAMPAIGN_DELETED',
          entityType: 'Campaign',
          entityId: before.id,
          before: campaignAuditSnapshot(before),
          after: { status: 'DELETED' },
          metadata: { preservedDailyPlans: before._count.dailyPlans },
        },
      });
    });
    return { deleted: true, id: before.id };
  });

  app.put<{ Params: { key: string }; Body: { value?: unknown } }>(
    '/api/settings/:key',
    async (request, reply) => {
      if (!safeSettingsKey(request.params.key)) {
        return reply.code(400).send({ error: 'This setting cannot be managed through the API' });
      }
      if (!request.body || request.body.value === undefined) {
        return reply.code(400).send({ error: 'A setting value is required' });
      }
      let value: unknown;
      try {
        value = validateSettingValue(request.params.key, request.body.value);
      } catch (error) {
        if (error instanceof SettingValidationError) {
          return reply.code(400).send({ error: error.message });
        }
        throw error;
      }
      return prisma.$transaction(async (tx) => {
        const before = await tx.setting.findUnique({ where: { key: request.params.key } });
        const setting = await tx.setting.upsert({
          where: { key: request.params.key },
          create: { key: request.params.key, value: value as never },
          update: { value: value as never },
        });
        await tx.auditLog.create({
          data: {
            actor: actor(request.headers),
            action: 'SETTING_UPDATED',
            entityType: 'Setting',
            entityId: setting.id,
            ...(before ? { before: { value: before.value } } : {}),
            after: { value: setting.value },
          },
        });
        return setting;
      });
    },
  );

  app.post<{
    Params: { id: string };
    Body: { action?: 'generate-shorts' | 'regenerate-clips' | 'reject' | 'archive' | 'reprocess' };
  }>('/api/videos/:id/action', async (request, reply) => {
    const action = request.body?.action;
    if (!action) return reply.code(400).send({ error: 'A video action is required' });
    const source = await prisma.videoSource.findUnique({ where: { id: request.params.id } });
    if (!source) return reply.code(404).send({ error: 'Video was not found' });
    if (['reprocess', 'regenerate-clips'].includes(action)) {
      const checksum = await sha256File(source.originalPath);
      if (checksum !== source.sha256) {
        return reply.code(409).send({ error: 'Original video checksum no longer matches' });
      }
    }
    const nextStatus =
      action === 'reject'
        ? 'REJECTED'
        : action === 'reprocess'
          ? 'TRANSCRIBING'
          : action === 'regenerate-clips'
            ? 'ANALYSING'
            : source.status;
    const metadata =
      typeof source.metadata === 'object' &&
      source.metadata !== null &&
      !Array.isArray(source.metadata)
        ? source.metadata
        : {};
    const updated = await prisma.$transaction(async (tx) => {
      const video = await tx.videoSource.update({
        where: { id: source.id },
        data: {
          status: nextStatus,
          metadata: {
            ...metadata,
            ...(action === 'archive'
              ? { archived: true, archivedAt: new Date().toISOString() }
              : {}),
            lastAdminAction: action,
          },
        },
      });
      if (action === 'generate-shorts') {
        await tx.videoClip.updateMany({
          where: { sourceId: source.id, status: 'CANDIDATE', totalScore: { gte: 75 } },
          data: { status: 'SELECTED' },
        });
      }
      await tx.auditLog.create({
        data: {
          actor: actor(request.headers),
          action: `VIDEO_${action.toUpperCase().replace('-', '_')}`,
          entityType: 'VideoSource',
          entityId: source.id,
          before: { status: source.status },
          after: { status: video.status },
        },
      });
      return video;
    });
    return updated;
  });

  return app;
}

function campaignAuditSnapshot(campaign: {
  name: string;
  objective: string;
  priority: string;
  startsAt: Date;
  endsAt: Date;
  audience: string[];
  callToAction: string;
  postsPerDay: number;
  postingTimes: string[];
  status: string;
}) {
  return {
    name: campaign.name,
    objective: campaign.objective,
    priority: campaign.priority,
    startsAt: campaign.startsAt.toISOString(),
    endsAt: campaign.endsAt.toISOString(),
    audience: campaign.audience,
    callToAction: campaign.callToAction,
    postsPerDay: campaign.postsPerDay,
    postingTimes: campaign.postingTimes,
    status: campaign.status,
  };
}

const onDemandPillars = [
  'AI_EDUCATION',
  'BUILDERS',
  'LEARNING',
  '1122',
  'TECHNOLOGY',
  'QUESTIONS',
  'COMMUNITY',
  'BEHIND_THE_SCENES',
] as const;

async function onDemandPillar(value?: string): Promise<string | undefined> {
  const normalized = value === 'ONE_ONE_TWO_TWO' ? '1122' : value?.trim() || '1122';
  const setting = await prisma.setting.findUnique({ where: { key: 'content_pillars' } });
  if (!Array.isArray(setting?.value)) {
    return onDemandPillars.find((pillar) => pillar === normalized);
  }
  const enabled = setting.value.flatMap((item): string[] => {
    if (typeof item === 'string') return [item === 'ONE_ONE_TWO_TWO' ? '1122' : item];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const definition = item as Record<string, unknown>;
    return typeof definition.id === 'string' && definition.enabled !== false ? [definition.id] : [];
  });
  return enabled.includes(normalized) ? normalized : undefined;
}

async function startWorkflow(
  workflowType: string,
  args: unknown[],
  workflowId: string,
): Promise<string> {
  const connection = await Connection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  });
  try {
    const client = new Client({
      connection,
      namespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
    });
    const handle = await client.workflow.start(workflowType, {
      taskQueue: process.env.TEMPORAL_TASK_QUEUE ?? '1122-marketing',
      workflowId,
      args,
    });
    return handle.workflowId;
  } finally {
    await connection.close();
  }
}
