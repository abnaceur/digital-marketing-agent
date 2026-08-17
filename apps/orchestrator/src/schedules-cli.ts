import { Client, Connection } from '@temporalio/client';
import { ensureMarketingSchedules, TemporalScheduleWriter } from './schedules.js';

const connection = await Connection.connect({
  address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
});
try {
  const client = new Client({
    connection,
    namespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  });
  const results = await ensureMarketingSchedules(new TemporalScheduleWriter(client));
  for (const result of results) console.info(`${result.id}: ${result.status.toUpperCase()}`);
} finally {
  await connection.close();
}
