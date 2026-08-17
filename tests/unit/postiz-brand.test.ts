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
    const source = await readFile(
      '../p2p-intra/1122-blog/content/themes/1122-kb/assets/images/1122-kb-light.svg',
      'utf8',
    );
    const logo = await readFile('docker/postiz/assets/1122-logo.svg', 'utf8');
    const sourcePaths = [...source.matchAll(/<path d="([^"]+)"/g)].slice(0, 4).map((match) => match[1]);
    for (const path of sourcePaths) expect(logo).toContain(`d="${path}"`);
    expect(logo).toContain('<title id="title">1122</title>');
  });

  it('layers branding onto the pinned upstream image without copying Postiz source', async () => {
    const dockerfile = await readFile('docker/postiz/Dockerfile', 'utf8');
    expect(dockerfile).toContain('FROM ${POSTIZ_UPSTREAM_IMAGE}');
    expect(dockerfile).toContain('ghcr.io/gitroomhq/postiz-app:v2.22.1');
    expect(dockerfile).toContain('/app/apps/frontend/.next/static');
    expect(dockerfile).toContain('/app/apps/frontend/public/logo.svg');
    expect(dockerfile).toContain('org.opencontainers.image.licenses="AGPL-3.0"');
  });
});
