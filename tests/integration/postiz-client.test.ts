import { describe, expect, it, vi } from 'vitest';
import { DryRunPostizClient } from '../../packages/postiz-client/src/dry-run-client.js';
import { HttpPostizClient } from '../../packages/postiz-client/src/http-client.js';

const request = {
  type: 'draft' as const,
  idempotencyKey: 'content-1:linkedin',
  targets: [
    {
      integrationId: 'integration-1',
      value: [{ content: 'A concrete idea.', image: [] }],
      settings: { __type: 'linkedin' },
    },
  ],
};

describe('Postiz clients', () => {
  it('keeps dry-run submission idempotent', async () => {
    const client = new DryRunPostizClient();
    const first = await client.createPost(request);
    const second = await client.createPost(request);
    expect(second).toEqual(first);
    expect(client.records.filter((record) => record.operation === 'createPost')).toHaveLength(1);
  });

  it('maps the internal contract to the public API payload', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({
        type: 'draft',
        date: expect.any(String),
        shortLink: false,
        tags: [],
        posts: [
          {
            integration: { id: 'integration-1' },
            value: [{ content: 'A concrete idea.', image: [] }],
            settings: { __type: 'linkedin' },
          },
        ],
      });
      return new Response(JSON.stringify([{ postId: 'post-1', integration: 'integration-1' }]), {
        status: 200,
      });
    });
    const client = new HttpPostizClient({
      baseUrl: 'https://postiz.example/public/v1',
      apiKey: 'test-key',
      fetchImpl: fetchImpl as typeof fetch,
    });
    expect(await client.createPost(request)).toMatchObject([
      { id: 'post-1', integrationId: 'integration-1' },
    ]);
  });
});
