export interface AdminAuthInput {
  path: string;
  token?: string;
  configuredToken?: string;
  nodeEnv?: string;
}

export function adminAuthDecision(input: AdminAuthInput): {
  allowed: boolean;
  status?: 401 | 503;
  error?: string;
} {
  if (!input.path.startsWith('/api/')) return { allowed: true };
  if (!input.configuredToken) {
    return input.nodeEnv === 'production'
      ? { allowed: false, status: 503, error: 'ADMIN_API_TOKEN is not configured' }
      : { allowed: true };
  }
  if (input.token !== input.configuredToken) {
    return { allowed: false, status: 401, error: 'Valid admin credentials are required' };
  }
  return { allowed: true };
}

export function safeSettingsKey(key: string): boolean {
  return [
    'approval_mode',
    'daily_content_target',
    'quality_thresholds',
    'research_sources',
    'publishing_preferences',
    'content_pillars',
    'content_channels',
  ].includes(key);
}
