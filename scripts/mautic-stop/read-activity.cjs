// Runs inside the existing Apply container over SSH. No credentials leave it.
const mysql = require('mysql2/promise');
async function readActivity(input, connection) {
  if (!Array.isArray(input) || input.length > 1000) throw new Error('invalid_batch');
  const result = [];
  for (const item of input) {
    if (!Number.isSafeInteger(item.contactId) || !item.email ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(item.since)) throw new Error('invalid_candidate');
    const [applicants] = await connection.execute(
      'SELECT id, email FROM applicants WHERE email = ? AND role = ? LIMIT 2',
      [item.email.trim().toLowerCase(), 'applicant']);
    // Never guess when identity is ambiguous or an existing link conflicts.
    if (applicants.length !== 1 || (item.applicantId && item.applicantId !== applicants[0].id)) continue;
    const id = applicants[0].id;
    const since = new Date(item.since);
    const [rows] = await connection.execute(`
      SELECT MIN(activity_at) AS activity_at FROM (
        SELECT created_at AS activity_at FROM gameone_sessions WHERE applicant_id = ? AND created_at >= ?
        UNION ALL SELECT created_at FROM gameone_command_logs WHERE applicant_id = ? AND created_at >= ?
        UNION ALL SELECT created_at FROM gametwo_sessions WHERE applicant_id = ? AND created_at >= ?
        UNION ALL SELECT created_at FROM gametwo_action_logs WHERE applicant_id = ? AND created_at >= ?
        UNION ALL SELECT updated_at FROM applicant_step_status
          WHERE applicant_id = ? AND updated_at >= ? AND last_transition_source = 'applicant'
            AND last_transition_by = applicant_id AND is_admin_override = 0
      ) activity`, [id, since, id, since, id, since, id, since, id, since]);
    if (rows[0].activity_at) result.push({contactId:item.contactId, applicantId:id,
      startedAt:new Date(rows[0].activity_at).toISOString()});
  }
  return result;
}
async function main() {
  let input = ''; for await (const chunk of process.stdin) { input += chunk; if (input.length > 1000000) throw new Error('oversize'); }
  const connection = await mysql.createConnection({host:process.env.DATABASE_HOST || 'mysql',
    port:Number(process.env.DATABASE_PORT || 3306), user:process.env.DATABASE_USER,
    password:process.env.DATABASE_PASSWORD, database:process.env.DATABASE_NAME,
    timezone:'Z', connectTimeout:10000});
  try {
    await connection.query("SET time_zone = '+00:00'");
    await connection.query('SET TRANSACTION READ ONLY');
    await connection.beginTransaction();
    const result = await readActivity(JSON.parse(input), connection);
    await connection.rollback();
    process.stdout.write(JSON.stringify(result));
  } finally { await connection.end(); }
}
if (require.main === module || !module.parent) main().catch(() => {process.stderr.write('apply_activity_read_failed\n');process.exitCode=1;});
module.exports = {readActivity};
