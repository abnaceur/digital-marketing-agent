import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('setup bootstrap', () => {
  it('reuses a verified branded Postiz image and retries unavailable upstream pulls', async () => {
    const script = await readFile('scripts/build-postiz.sh', 'utf8');
    expect(script).toContain('is_valid_branded_image');
    expect(script).toContain('Postiz branded image: REUSED');
    expect(script).toContain('for attempt in 1 2 3 4');
    expect(script).toContain('timeout 300 docker pull "$upstream_image"');
    expect(script).toContain('Check DNS/network access');
  });

  it('isolates application image retries from the already-built Postiz image', async () => {
    const script = await readFile('scripts/build-app-images.sh', 'utf8');
    expect(script).toContain('node:20-bookworm-slim');
    expect(script).toContain('mwader/static-ffmpeg:7.1.1');
    expect(script).toContain('pull_with_retry');
    expect(script).toContain('timeout 300 docker pull "$image"');
    expect(script).toContain('./scripts/import-static-ffmpeg.sh');
    expect(script).toContain('academy.1122.marketing.build-fingerprint');
    expect(script).toContain('all_runtime_images_current');
    expect(script).toContain(
      '--label "academy.1122.marketing.build-fingerprint=$build_fingerprint"',
    );
    expect(script).toContain('campaigns config');
    expect(script).toMatch(/DOCKER_BUILDKIT=0 docker build .* --target api/u);
    expect(script).toMatch(/DOCKER_BUILDKIT=0 docker build .* --target orchestrator/u);
    expect(script).toMatch(/DOCKER_BUILDKIT=0 docker build .* --target admin/u);
    expect(script).not.toContain('build postiz');

    const setup = await readFile('scripts/setup.sh', 'utf8');
    expect(setup).toContain('./scripts/build-app-images.sh');
    expect(setup).toContain(
      'docker compose --profile app up -d --no-build --force-recreate marketing-api marketing-orchestrator marketing-admin',
    );
    expect(setup).toContain('Postiz administrator password: MISSING');
  });

  it('verifies the direct-registry FFmpeg fallback before importing it', async () => {
    const script = await readFile('scripts/import-static-ffmpeg.sh', 'utf8');
    expect(script).toContain('registry-1.docker.io');
    expect(script).toContain('sha256sum');
    expect(script).toContain('layer digest mismatch');
    expect(script).toContain('--continue-at -');
    expect(script).toContain('partial file retained for retry');
    expect(script).toContain("grep -q 'ffmpeg version 7.1.1'");
    expect(script).toContain("grep -q 'ffprobe version 7.1.1'");
  });

  it('provisions and verifies the configured Postiz administrator via HTTP', async () => {
    const script = await readFile('scripts/ensure-postiz-admin.sh', 'utf8');
    expect(script).toContain('/api/auth/register');
    expect(script).toContain('/api/auth/login');
    expect(script).toContain('/api/user/self');
    expect(script).toContain('["ADMIN", "SUPERADMIN"]');
    const example = await readFile('.env.example', 'utf8');
    expect(example).toMatch(/^POSTIZ_ADMIN_EMAIL=abdeljalil@1122\.academy$/m);
    expect(example).toMatch(/^POSTIZ_ADMIN_PASSWORD=$/m);
    expect(example).toMatch(/^TEMPORAL_UI_PORT=8088$/m);
  });
});
