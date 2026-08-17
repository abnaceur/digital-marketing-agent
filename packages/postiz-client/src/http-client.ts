import type {
  AnalyticsRequest,
  CreatePostRequest,
  MediaUpload,
  PostizAnalytics,
  PostizClient,
  PostizIntegration,
  PostizMedia,
  PostizPost,
  PostizPostFilters,
  SchedulePostRequest,
} from './types.js';

export interface PostizHttpConfig {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class PostizApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

type JsonObject = Record<string, any>;

export class HttpPostizClient implements PostizClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: PostizHttpConfig) {
    if (!config.apiKey) throw new Error('Postiz API key is required');
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async isConnected(): Promise<boolean> {
    const result = await this.request<{ connected: boolean }>('/is-connected');
    return result.connected;
  }

  getIntegrations(): Promise<PostizIntegration[]> {
    return this.request<PostizIntegration[]>('/integrations');
  }

  async createPost(request: CreatePostRequest): Promise<PostizPost[]> {
    return this.sendPost(request.type, request.date ?? new Date().toISOString(), request);
  }

  async schedulePost(request: SchedulePostRequest): Promise<PostizPost[]> {
    return this.sendPost('schedule', request.scheduledAt, request);
  }

  async getPost(id: string, filters: PostizPostFilters): Promise<PostizPost | undefined> {
    return (await this.getPosts(filters)).find((post) => post.id === id);
  }

  async getPosts(filters: PostizPostFilters): Promise<PostizPost[]> {
    const query = new URLSearchParams({
      startDate: filters.startDate,
      endDate: filters.endDate,
    });
    if (filters.customer) query.set('customer', filters.customer);
    const result = await this.request<{ posts: JsonObject[] }>(`/posts?${query.toString()}`);
    return result.posts.map((post) => ({
      id: String(post.id),
      integrationId: String(post.integration?.id ?? ''),
      ...(typeof post.content === 'string' ? { content: post.content } : {}),
      ...(typeof post.publishDate === 'string' ? { publishDate: post.publishDate } : {}),
      ...(typeof post.releaseURL === 'string' ? { releaseURL: post.releaseURL } : {}),
      ...(typeof post.integration?.providerIdentifier === 'string'
        ? { providerIdentifier: String(post.integration.providerIdentifier) }
        : {}),
      raw: post,
    }));
  }

  getAnalytics(request: AnalyticsRequest): Promise<PostizAnalytics> {
    if ((request.postId ? 1 : 0) + (request.integrationId ? 1 : 0) !== 1) {
      throw new Error('Exactly one of postId or integrationId is required');
    }
    const path = request.postId
      ? `/analytics/post/${encodeURIComponent(request.postId)}`
      : `/analytics/${encodeURIComponent(request.integrationId!)}`;
    return this.request<PostizAnalytics>(`${path}?date=${request.days}`);
  }

  async uploadMedia(file: MediaUpload): Promise<PostizMedia> {
    const form = new FormData();
    form.append('file', file.data, file.name);
    return this.request<PostizMedia>('/upload', { method: 'POST', body: form }, false);
  }

  private async sendPost(
    type: 'draft' | 'now' | 'schedule',
    date: string,
    request: Omit<CreatePostRequest, 'type' | 'date'>,
  ): Promise<PostizPost[]> {
    const payload = {
      type,
      date,
      shortLink: request.shortLink ?? false,
      tags: request.tags ?? [],
      posts: request.targets.map((target) => ({
        integration: { id: target.integrationId },
        value: target.value,
        settings: target.settings,
      })),
    };
    const result = await this.request<Array<{ postId: string; integration: string }>>('/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return result.map((item) => ({ id: item.postId, integrationId: item.integration, raw: item }));
  }

  private async request<T>(path: string, init: RequestInit = {}, json = true): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          Authorization: this.apiKey,
          ...(json ? { 'Content-Type': 'application/json' } : {}),
          ...init.headers,
        },
        signal: controller.signal,
      });
      const text = await response.text();
      let body: unknown = undefined;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      if (!response.ok) {
        throw new PostizApiError(
          `Postiz request failed with HTTP ${response.status}`,
          response.status,
          body,
          response.status === 429 || response.status >= 500,
        );
      }
      return body as T;
    } catch (error) {
      if (error instanceof PostizApiError) throw error;
      throw new PostizApiError(
        error instanceof Error ? error.message : 'Postiz network failure',
        0,
        undefined,
        true,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
