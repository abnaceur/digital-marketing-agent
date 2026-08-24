import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodexCliEngine, type CodexCommandRunner } from '../../packages/ai/src/index.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true })));
});

describe('CodexCliEngine', () => {
  it('requires ChatGPT auth, parses JSONL results, usage, and persists the event log', async () => {
    const generatedRoot = await mkdtemp(join(tmpdir(), '1122-codex-test-'));
    temporaryDirectories.push(generatedRoot);
    const commandRunner = vi.fn<CodexCommandRunner>(async (input) => {
      if (input.args[0] === 'login') {
        return { exitCode: 0, stdout: 'Logged in using ChatGPT\n', stderr: '' };
      }
      await writeFile(join(input.cwd, 'result.bin'), 'artifact');
      return {
        exitCode: 0,
        stdout: [
          JSON.stringify({ type: 'thread.started', thread_id: 'thread-123' }),
          JSON.stringify({
            type: 'item.completed',
            item: { type: 'agent_message', text: JSON.stringify({ answer: 'ready' }) },
          }),
          JSON.stringify({
            type: 'turn.completed',
            usage: { input_tokens: 12, cached_input_tokens: 3, output_tokens: 5 },
          }),
        ].join('\n'),
        stderr: '',
      };
    });
    const engine = new CodexCliEngine({ generatedRoot, commandRunner });
    const result = await engine.runStructured<{ answer: string }>({
      prompt: 'Return ready.',
      artifacts: ['result.bin'],
      outputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['answer'],
        properties: { answer: { type: 'string' } },
      },
    });

    expect(result.output).toEqual({ answer: 'ready' });
    expect(result.artifacts?.['result.bin']?.toString('utf8')).toBe('artifact');
    expect(result.trace).toMatchObject({
      threadId: 'thread-123',
      usage: { inputTokens: 12, cachedInputTokens: 3, outputTokens: 5, totalTokens: 17 },
    });
    expect(await readFile(resolve(generatedRoot, result.trace.logReference), 'utf8')).toContain(
      'thread.started',
    );
    expect(commandRunner.mock.calls[1]?.[0].stdin).toBe('Return ready.');
    expect(commandRunner.mock.calls[1]?.[0].args).not.toContain('Return ready.');
    expect(commandRunner.mock.calls[1]?.[0].args).toContain(
      '--dangerously-bypass-approvals-and-sandbox',
    );
  });

  it('rejects API-key authentication and explains the device login command', async () => {
    const commandRunner: CodexCommandRunner = async () => ({
      exitCode: 0,
      stdout: 'Logged in using an API key\n',
      stderr: '',
    });
    const engine = new CodexCliEngine({ commandRunner });
    await expect(
      engine.runStructured({ prompt: 'test', outputSchema: { type: 'object' } }),
    ).rejects.toThrow('codex login --device-auth');
  });

  it('recovers an image artifact from the Codex generated-images directory', async () => {
    const codexHome = await mkdtemp(join(tmpdir(), '1122-codex-home-test-'));
    temporaryDirectories.push(codexHome);
    const threadId = 'thread-image-123';
    const commandRunner: CodexCommandRunner = async (input) => {
      if (input.args[0] === 'login') {
        return { exitCode: 0, stdout: 'Logged in using ChatGPT\n', stderr: '' };
      }
      const directory = join(codexHome, 'generated_images', threadId);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, 'generated.png'), Buffer.from('recovered-image'));
      return {
        exitCode: 0,
        stdout: [
          JSON.stringify({ type: 'thread.started', thread_id: threadId }),
          JSON.stringify({
            type: 'item.completed',
            item: { type: 'agent_message', text: JSON.stringify({ completed: true }) },
          }),
        ].join('\n'),
        stderr: '',
      };
    };
    const engine = new CodexCliEngine({ codexHome, commandRunner });
    const result = await engine.runStructured<{ completed: boolean }>({
      prompt: 'Generate an image.',
      artifacts: ['underlying.png'],
      outputSchema: { type: 'object' },
    });
    expect(result.artifacts?.['underlying.png']?.toString()).toBe('recovered-image');
  });
});
