const {Connection} = require('@temporalio/client');
const {setTimeout: delay} = require('node:timers/promises');

async function waitForTemporal() {
  for (;;) {
    let connection;
    try {
      connection = await Connection.connect({address: process.env.TEMPORAL_ADDRESS, connectTimeout: '5s'});
      await connection.withDeadline(Date.now() + 5000, () =>
        connection.workflowService.describeNamespace({namespace: 'default'}));
      console.log('Postiz startup: Temporal namespace is ready');
      return;
    } catch {
      console.log('Postiz startup: waiting for the Temporal namespace');
    } finally {
      if (connection) await connection.close();
    }
    await delay(5000);
  }
}
async function prepareProductionDatabase() {
  const {PrismaClient} = require('@prisma/client');
  const db = new PrismaClient();
  let tables;
  try {
    tables = await db.$queryRawUnsafe('SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname=current_schema()');
  } finally {
    await db.$disconnect();
  }
  if (!tables.length) {
    // First installation. Prisma refuses destructive changes without explicit approval.
    require('node:child_process').execFileSync('pnpm', [
      'dlx', 'prisma@6.5.0', 'db', 'push', '--skip-generate', '--schema',
      './libraries/nestjs-libraries/src/database/prisma/schema.prisma'
    ], {stdio: 'inherit'});
  } else if (!['Post', 'Integration'].every(name => tables.some(t => t.tablename === name))) {
    throw new Error('Incomplete Postiz schema: review the production database migration.');
  }
}
async function main() {
  await waitForTemporal();
  if (process.argv.includes('--production')) await prepareProductionDatabase();
}
main().catch(() => {console.error('Postiz startup prerequisites failed'); process.exitCode = 1;});
