import { describe, expect, it } from 'vitest';
import { resolveRuntimeMediaPath } from '../../packages/postiz-client/src/submission-repository.js';

describe('Postiz submission media paths', () => {
  it('rebases a host generated-media path into the runtime generated root', () => {
    expect(
      resolveRuntimeMediaPath('/home/operator/project/generated/images/content-id/instagram.png', {
        GENERATED_ROOT: '/app/generated',
      }),
    ).toBe('/app/generated/images/content-id/instagram.png');
  });

  it('rebases original media into the runtime materials root', () => {
    expect(
      resolveRuntimeMediaPath('/srv/1122/materials/images/original.png', {
        MEDIA_ROOT: '/app/materials',
      }),
    ).toBe('/app/materials/images/original.png');
  });

  it('leaves paths outside managed media roots unchanged', () => {
    expect(resolveRuntimeMediaPath('/tmp/external.png', {})).toBe('/tmp/external.png');
  });
});
