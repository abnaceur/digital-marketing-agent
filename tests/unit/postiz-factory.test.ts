import { describe, expect, it } from 'vitest';
import {
  createPostizClient,
  createPostizReadClient,
  DryRunPostizClient,
  HttpPostizClient,
} from '../../packages/postiz-client/src/index.js';

describe('Postiz client factories', () => {
  const configured = {
    POSTIZ_URL: 'https://postiz.example.test/api/public/v1',
    POSTIZ_API_KEY: 'test-key',
    POSTIZ_SUBMISSION_ENABLED: 'false',
  } as NodeJS.ProcessEnv;

  it('keeps publishing in dry-run mode while allowing read-only integration checks', () => {
    expect(createPostizClient(configured)).toBeInstanceOf(DryRunPostizClient);
    expect(createPostizReadClient(configured)).toBeInstanceOf(HttpPostizClient);
  });

  it('uses the dry-run client for reads when Postiz credentials are incomplete', () => {
    expect(createPostizReadClient({})).toBeInstanceOf(DryRunPostizClient);
  });
});
