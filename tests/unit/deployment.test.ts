import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('self-hosted deployment', () => {
  it('keeps Postiz and marketing persistence isolated', async () => {
    const compose = await readFile('docker-compose.yml', 'utf8');
    expect(compose).toContain('postiz:');
    expect(compose).toContain('ghcr.io/gitroomhq/postiz-app');
    expect(compose).toContain('docker/postiz/Dockerfile');
    expect(compose).toContain('1122/postiz:v2.22.1-1122');
    expect(compose).toContain('postiz-postgres:');
    expect(compose).toContain('postiz-redis:');
    expect(compose).toContain('marketing-postgres:');
    expect(compose).toContain('postiz-postgres-data:');
    expect(compose).toContain('marketing-postgres-data:');
    expect(compose).toContain('http://postiz:5000/api/public/v1');
  });

  it('does not place Postiz or provider secrets in tracked configuration', async () => {
    const example = await readFile('.env.example', 'utf8');
    expect(example).toMatch(/^POSTIZ_JWT_SECRET=$/m);
    expect(example).toMatch(/^POSTIZ_DB_PASSWORD=$/m);
    expect(example).toMatch(/^POSTIZ_API_KEY=$/m);
    expect(example).toMatch(/^X_API_SECRET=$/m);
    expect(example).toMatch(/^POSTIZ_ADMIN_PASSWORD=$/m);
  });

  it('routes the production admin and Postiz domains through Traefik HTTPS only', async () => {
    const compose = await readFile('docker-compose.prod.yml', 'utf8');
    const script = await readFile('scripts/prod-up.sh', 'utf8');

    expect(compose).toContain('traefik:v3.7.1');
    expect(compose).toContain('Host(`marketing.1122.academy`)');
    expect(compose).toContain('Host(`postiz.1122.academy`)');
    expect(compose).toContain('certificatesresolvers.letsencrypt.acme.httpchallenge=true');
    expect(compose).toContain('ports: !override []');
    expect(script).toContain('docker-compose.prod.yml');
    expect(script).toContain('db:migrate:deploy');
    expect(script).toContain('--check');
  });

  it('exports compiled JavaScript at runtime and starts services from the repository root', async () => {
    const packageNames = [
      'ai',
      'analytics',
      'database',
      'media',
      'postiz-client',
      'research',
      'shared',
      'strategy',
    ];
    for (const name of packageNames) {
      const manifest = JSON.parse(await readFile(`packages/${name}/package.json`, 'utf8')) as {
        exports: { '.': { types: string; default: string } };
      };
      expect(manifest.exports['.'].types).toBe('./src/index.ts');
      expect(manifest.exports['.'].default).toBe('./dist/index.js');
    }

    for (const name of ['api', 'worker', 'orchestrator']) {
      const manifest = JSON.parse(await readFile(`apps/${name}/package.json`, 'utf8')) as {
        scripts: { start: string };
      };
      expect(manifest.scripts.start).toContain('cd ../..');
      expect(manifest.scripts.start).toContain(`apps/${name}/dist/`);
    }

    const dockerfile = await readFile('docker/Dockerfile', 'utf8');
    expect(dockerfile).toContain('COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./');
    expect(dockerfile.indexOf('RUN pnpm install --frozen-lockfile')).toBeLessThan(
      dockerfile.indexOf('COPY apps ./apps'),
    );
    expect(dockerfile).toContain('RUN pnpm install --frozen-lockfile');
    expect(dockerfile).not.toContain('--frozen-lockfile=false');
  });
});
