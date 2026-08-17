import { NativeConnection, Worker } from '@temporalio/worker';
import { activities } from './activities.js';

async function run(): Promise<void> {
  const connection = await NativeConnection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  });
  const worker = await Worker.create({
    connection,
    namespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
    taskQueue: process.env.TEMPORAL_TASK_QUEUE ?? '1122-marketing',
    workflowsPath: new URL('./workflows.js', import.meta.url).pathname,
    activities,
  });
  await worker.run();
}

run().catch((error) => {
  console.error(
    JSON.stringify({
      event: 'temporal_worker_failed',
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
