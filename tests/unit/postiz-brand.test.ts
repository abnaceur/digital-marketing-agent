import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('1122 Postiz branding', () => {
  it('uses the canonical palette and forces both Postiz modes to the dark treatment', async () => {
    const css = await readFile('docker/postiz/1122-theme.css', 'utf8');
    for (const color of ['#0B0B0F', '#1E6BFF', '#00E5FF', '#2A2A35', '#F7F8FA']) {
      expect(css).toContain(color);
    }
    expect(css).toContain(':root .dark');
    expect(css).toContain(':root .light');
    expect(css).toContain('--new-btn-primary: #1E6BFF');
    expect(css).toContain('[class*="text-[#FC69FF]"]');
    expect(css).toContain('[class*="bg-[#612BD3]"]');
    expect(css).toContain('--1122-theme: branded');
    expect(css).not.toMatch(/:\s*#612(?:a|b)d[35]/i);
  });

  it('uses the authentic 1122 vector geometry for all Postiz logo surfaces', async () => {
    const logo = await readFile('docker/postiz/assets/1122-logo.svg', 'utf8');
    const canonicalGeometry = [
      'M4 28 34 9h28v82H38V34L4 51V28Z',
      'M70 28 100 9h28v82h-24V34L70 51V28Z',
      'M140 44v-8c0-17 11-27 30-27h28c21 0 33 11 33 29 0 15-7 24-23 32l-37 4h60v17h-91V75l54-28c8-4 11-8 11-13 0-5-4-7-10-7h-25c-6 0-9 3-9 9v8h-21Z',
      'M237 44v-8c0-17 11-27 30-27h28c21 0 33 11 33 29 0 15-7 24-23 32l-37 4h60v17h-91V75l54-28c8-4 11-8 11-13 0-5-4-7-10-7h-25c-6 0-9 3-9 9v8h-21Z',
    ];
    for (const path of canonicalGeometry) expect(logo).toContain(`d="${path}"`);
    expect(logo).toContain('<title id="title">1122</title>');
  });

  it('layers branding and OAuth diagnostics onto the pinned upstream image', async () => {
    const dockerfile = await readFile('docker/postiz/Dockerfile', 'utf8');
    expect(dockerfile).toContain('FROM ${POSTIZ_UPSTREAM_IMAGE}');
    expect(dockerfile).toContain('ghcr.io/gitroomhq/postiz-app:v2.22.1');
    expect(dockerfile).toContain('/app/apps/frontend/.next/static');
    expect(dockerfile).toContain('/app/apps/frontend/public/logo.svg');
    expect(dockerfile).toContain('org.opencontainers.image.licenses="AGPL-3.0"');
    expect(dockerfile).toContain('apply-oauth-diagnostics.mjs');
    expect(dockerfile).not.toContain('pnpm run build:backend');
  });

  it('preserves the original social authentication error without logging credentials', async () => {
    const patch = await readFile('docker/postiz/apply-oauth-diagnostics.mjs', 'utf8');
    expect(patch).toContain('Social integration authentication failed');
    expect(patch).toContain('authorization-code exchange');
    expect(patch).toContain('long-lived token exchange');
    expect(patch).toContain('profile lookup');
    expect(patch).toContain('codeVerifier: redirectUri');
    expect(patch).toContain("formData.append('redirect_uri', params.codeVerifier)");
    expect(patch).toContain('force_reauth=true');
    expect(patch).toContain('instagram_business_manage_messages');
    expect(patch).toContain('`&redirect_uri=\\${redirectUri}&response_type=code`');
    expect(patch).not.toContain(
      "console.error('Instagram standalone authentication failed:', err)",
    );
  });
});
