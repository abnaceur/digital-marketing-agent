import type { UtmInput } from './types.js';

export function addUtmTags(input: UtmInput): string {
  const url = new URL(input.url);
  url.searchParams.set('utm_source', input.source.toLowerCase());
  url.searchParams.set('utm_medium', input.medium ?? 'social');
  url.searchParams.set('utm_campaign', input.campaign);
  url.searchParams.set('utm_content', input.contentId);
  return url.toString();
}
