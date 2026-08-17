import { createHash } from 'node:crypto';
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

export interface DryRunRecord {
  operation: string;
  request: unknown;
  recordedAt: string;
}

export class DryRunPostizClient implements PostizClient {
  readonly records: DryRunRecord[] = [];
  private readonly postsByKey = new Map<string, PostizPost[]>();

  constructor(private readonly integrations: PostizIntegration[] = []) {}

  async isConnected(): Promise<boolean> {
    return true;
  }

  async getIntegrations(): Promise<PostizIntegration[]> {
    return structuredClone(this.integrations);
  }

  async createPost(request: CreatePostRequest): Promise<PostizPost[]> {
    return this.recordPost('createPost', request.idempotencyKey, request.targets, request);
  }

  async schedulePost(request: SchedulePostRequest): Promise<PostizPost[]> {
    return this.recordPost('schedulePost', request.idempotencyKey, request.targets, request);
  }

  async getPost(id: string, filters: PostizPostFilters): Promise<PostizPost | undefined> {
    void filters;
    return [...this.postsByKey.values()].flat().find((post) => post.id === id);
  }

  async getPosts(filters: PostizPostFilters): Promise<PostizPost[]> {
    void filters;
    return [...this.postsByKey.values()].flat();
  }

  async getAnalytics(request: AnalyticsRequest): Promise<PostizAnalytics> {
    this.record('getAnalytics', request);
    return [];
  }

  async uploadMedia(file: MediaUpload): Promise<PostizMedia> {
    const id = createHash('sha256').update(file.name).digest('hex').slice(0, 16);
    const result = { id: `dry-media-${id}`, name: file.name, path: `dry-run://${file.name}` };
    this.record('uploadMedia', { name: file.name });
    return result;
  }

  private recordPost(
    operation: string,
    key: string,
    targets: Array<{ integrationId: string }>,
    request: unknown,
  ): PostizPost[] {
    const existing = this.postsByKey.get(key);
    if (existing) return existing;
    const posts = targets.map((target, index) => ({
      id: `dry-post-${createHash('sha256').update(`${key}:${index}`).digest('hex').slice(0, 16)}`,
      integrationId: target.integrationId,
      raw: request,
    }));
    this.postsByKey.set(key, posts);
    this.record(operation, request);
    return posts;
  }

  private record(operation: string, request: unknown): void {
    this.records.push({ operation, request, recordedAt: new Date().toISOString() });
  }
}
