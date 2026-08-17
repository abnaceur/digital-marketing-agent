import './load-env.js';
import { Client, Connection } from '@temporalio/client';
import {
  contentGenerationWorkflow,
  dailyMarketingWorkflow,
  dailyLearningWorkflow,
  dailyPlanWorkflow,
  dailyResearchWorkflow,
  metricsSyncWorkflow,
  postizSubmissionWorkflow,
  videoProcessingWorkflow,
} from '../apps/orchestrator/src/workflows.js';

const command = process.argv[2];
if (!command) throw new Error('A command is required');
const connection = await Connection.connect({
  address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
});
const client = new Client({ connection, namespace: process.env.TEMPORAL_NAMESPACE ?? 'default' });
const taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? '1122-marketing';
const day = new Date().toISOString().slice(0, 10);

const jobs: Record<string, { workflow: (...args: never[]) => Promise<unknown>; args: never[] }> = {
  'research:daily': { workflow: dailyResearchWorkflow, args: [] },
  'strategy:daily': { workflow: dailyPlanWorkflow, args: [] },
  'videos:process': {
    workflow: videoProcessingWorkflow as (...args: never[]) => Promise<unknown>,
    args: ['pending' as never],
  },
  'content:generate': {
    workflow: contentGenerationWorkflow as (...args: never[]) => Promise<unknown>,
    args: ['daily-plan' as never],
  },
  'postiz:sync': { workflow: metricsSyncWorkflow, args: [] },
  'marketing:daily': { workflow: dailyMarketingWorkflow, args: [] },
  'learning:daily': { workflow: dailyLearningWorkflow, args: [] },
  'postiz:submit': {
    workflow: postizSubmissionWorkflow as (...args: never[]) => Promise<unknown>,
    args: ['approved' as never],
  },
};
const job = jobs[command];
if (!job) throw new Error(`Unknown command: ${command}`);
const handle = await client.workflow.start(job.workflow, {
  taskQueue,
  workflowId: `1122-${command.replace(':', '-')}-${day}-${Date.now()}`,
  args: job.args,
});
console.info(`Started ${command}: ${handle.workflowId}`);
await connection.close();
