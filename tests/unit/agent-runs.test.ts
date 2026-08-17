import type { AgentRun } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import {
  AgentRunTracker,
  type AgentRunRepository,
  type CompleteAgentRunInput,
  type StartAgentRunInput,
} from '../../packages/database/src/agent-runs.js';

class MemoryAgentRunRepository implements AgentRunRepository {
  starts: StartAgentRunInput[] = [];
  completions: CompleteAgentRunInput[] = [];
  failures: Array<{ id: string; error: string }> = [];

  async start(input: StartAgentRunInput): Promise<Pick<AgentRun, 'id'>> {
    this.starts.push(input);
    return { id: 'run-1' };
  }

  async complete(input: CompleteAgentRunInput): Promise<void> {
    this.completions.push(input);
  }

  async fail(id: string, error: string): Promise<void> {
    this.failures.push({ id, error });
  }
}

describe('AgentRunTracker', () => {
  it('records successful operations with output references', async () => {
    const repository = new MemoryAgentRunRepository();
    const operation = vi.fn(async () => ({ id: 'research-42', count: 3 }));
    const result = await new AgentRunTracker(repository).run({
      type: 'RESEARCH',
      inputReference: 'daily:2026-08-14',
      operation,
      outputReference: (value) => `research:${value.id}`,
      completionMetadata: (value) => ({ count: value.count }),
    });

    expect(result.count).toBe(3);
    expect(repository.starts).toMatchObject([
      { type: 'RESEARCH', inputReference: 'daily:2026-08-14' },
    ]);
    expect(repository.completions).toEqual([
      { id: 'run-1', outputReference: 'research:research-42', metadata: { count: 3 } },
    ]);
    expect(repository.failures).toEqual([]);
  });

  it('records failures and rethrows the original error', async () => {
    const repository = new MemoryAgentRunRepository();
    const expected = new Error('provider unavailable');
    await expect(
      new AgentRunTracker(repository).run({
        type: 'RESEARCH',
        operation: async () => {
          throw expected;
        },
      }),
    ).rejects.toBe(expected);
    expect(repository.completions).toEqual([]);
    expect(repository.failures).toEqual([{ id: 'run-1', error: 'provider unavailable' }]);
  });
});
