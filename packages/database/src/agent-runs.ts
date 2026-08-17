import type { AgentRun, AgentRunType, Prisma } from '@prisma/client';
import { prisma } from './index.js';

export interface StartAgentRunInput {
  type: AgentRunType;
  inputReference?: string;
  metadata?: Prisma.InputJsonValue;
}

export interface CompleteAgentRunInput {
  id: string;
  outputReference?: string;
  metadata?: Prisma.InputJsonValue;
}

export interface AgentRunRepository {
  start(input: StartAgentRunInput): Promise<Pick<AgentRun, 'id'>>;
  complete(input: CompleteAgentRunInput): Promise<void>;
  fail(id: string, error: string): Promise<void>;
}

export class PrismaAgentRunRepository implements AgentRunRepository {
  async start(input: StartAgentRunInput): Promise<Pick<AgentRun, 'id'>> {
    return prisma.agentRun.create({
      data: {
        type: input.type,
        status: 'RUNNING',
        ...(input.inputReference ? { inputReference: input.inputReference } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      },
      select: { id: true },
    });
  }

  async complete(input: CompleteAgentRunInput): Promise<void> {
    await prisma.agentRun.update({
      where: { id: input.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        ...(input.outputReference ? { outputReference: input.outputReference } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      },
    });
  }

  async fail(id: string, error: string): Promise<void> {
    await prisma.agentRun.update({
      where: { id },
      data: { status: 'FAILED', completedAt: new Date(), error },
    });
  }
}

export interface TrackAgentRunInput<T> extends StartAgentRunInput {
  operation: () => Promise<T>;
  outputReference?: (result: T) => string | undefined;
  completionMetadata?: (result: T) => Prisma.InputJsonValue | undefined;
}

export class AgentRunTracker {
  constructor(private readonly repository: AgentRunRepository) {}

  async run<T>(input: TrackAgentRunInput<T>): Promise<T> {
    const run = await this.repository.start(input);
    try {
      const result = await input.operation();
      const outputReference = input.outputReference?.(result);
      const metadata = input.completionMetadata?.(result);
      await this.repository.complete({
        id: run.id,
        ...(outputReference ? { outputReference } : {}),
        ...(metadata ? { metadata } : {}),
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.fail(run.id, message.slice(0, 10_000));
      throw error;
    }
  }
}
