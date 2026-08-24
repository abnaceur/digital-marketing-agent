import { describe, expect, it } from 'vitest';
import { loginDetails } from '../../apps/api/src/codex-runtime.js';

describe('CodexRuntime device login details', () => {
  it('extracts the current Codex CLI device URL and variable-length code through ANSI styling', () => {
    const output = [
      '1. Open this link in your browser',
      '   \u001b[94mhttps://auth.openai.com/codex/device\u001b[0m',
      '2. Enter this one-time code \u001b[90m(expires in 15 minutes)\u001b[0m',
      '   \u001b[94mAB12-C3DEF\u001b[0m',
    ].join('\n');

    expect(loginDetails(output)).toEqual({
      verificationUrl: 'https://auth.openai.com/codex/device',
      userCode: 'AB12-C3DEF',
    });
  });
});
