export interface PostizIntegration {
  id: string;
  name: string;
  identifier: string;
  picture?: string;
  disabled: boolean;
  profile?: string;
  customer?: { id: string; name: string };
}

export interface PostizMedia {
  id: string;
  name?: string;
  path: string;
  organizationId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MediaUpload {
  name: string;
  data: Blob;
}

export interface PostValue {
  content: string;
  image: Array<Pick<PostizMedia, 'id' | 'path'>>;
}

export interface PostTarget {
  integrationId: string;
  value: PostValue[];
  settings: Record<string, unknown> & { __type: string };
}

export interface CreatePostRequest {
  type: 'draft' | 'now';
  date?: string;
  shortLink?: boolean;
  tags?: Array<Record<string, unknown>>;
  targets: PostTarget[];
  idempotencyKey: string;
}

export interface SchedulePostRequest extends Omit<CreatePostRequest, 'type' | 'date'> {
  scheduledAt: string;
}

export interface PostizPost {
  id: string;
  integrationId: string;
  content?: string;
  publishDate?: string;
  releaseURL?: string;
  providerIdentifier?: string;
  raw?: unknown;
}

export interface PostizPostFilters {
  startDate: string;
  endDate: string;
  customer?: string;
}

export interface AnalyticsRequest {
  postId?: string;
  integrationId?: string;
  days: number;
}

export interface AnalyticsSeries {
  label: string;
  data: Array<{ total: string; date: string }>;
  percentageChange?: number;
}

export type PostizAnalytics = AnalyticsSeries[];

export interface PostizClient {
  isConnected(): Promise<boolean>;
  getIntegrations(): Promise<PostizIntegration[]>;
  createPost(request: CreatePostRequest): Promise<PostizPost[]>;
  schedulePost(request: SchedulePostRequest): Promise<PostizPost[]>;
  getPost(id: string, filters: PostizPostFilters): Promise<PostizPost | undefined>;
  getPosts(filters: PostizPostFilters): Promise<PostizPost[]>;
  getAnalytics(request: AnalyticsRequest): Promise<PostizAnalytics>;
  uploadMedia(file: MediaUpload): Promise<PostizMedia>;
}
