import { describe, expect, it } from 'vitest';
import { addUtmTags } from '../../packages/shared/src/utm.js';

describe('UTM generation', () => {
  it('preserves existing query parameters', () => {
    const result = new URL(
      addUtmTags({
        url: 'https://1122.example/apply?ref=site',
        source: 'LinkedIn',
        campaign: 'sahara',
        contentId: 'content-123',
      }),
    );
    expect(result.searchParams.get('ref')).toBe('site');
    expect(result.searchParams.get('utm_source')).toBe('linkedin');
    expect(result.searchParams.get('utm_medium')).toBe('social');
    expect(result.searchParams.get('utm_content')).toBe('content-123');
  });
});
