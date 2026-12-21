// Runs inside the Apply container. Reads only the minimum fields needed by the mailer sync.
const mysql = require('mysql2/promise');

async function read(connection) {
  const [rows] = await connection.query(`
    SELECT a.id AS applicant_id, LOWER(TRIM(a.email)) AS email,
           NULLIF(TRIM(a.first_name), '') AS first_name,
           CASE WHEN g1.status = 'passed' THEN 'gametwo' ELSE 'gameone' END AS target_game,
           CASE WHEN g1.status = 'passed' THEN g2.started_at ELSE COALESCE(g1.started_at, a.created_at) END AS target_started_at,
           CASE WHEN g1.status = 'passed' THEN g2.status ELSE g1.status END AS target_status
      FROM applicants a
      LEFT JOIN applicant_step_status g1 ON g1.applicant_id=a.id AND g1.step='gameone'
      LEFT JOIN applicant_step_status g2 ON g2.applicant_id=a.id AND g2.step='gametwo'
     WHERE a.role='applicant' AND a.status='active'
       AND NOT (g2.status = 'passed')
       AND (CASE WHEN g1.status = 'passed' THEN g2.started_at ELSE COALESCE(g1.started_at, a.created_at) END)
             <= UTC_TIMESTAMP() - INTERVAL 2 DAY
       AND a.email IS NOT NULL AND TRIM(a.email) <> ''`);
  return rows.map(row => ({
    applicantId: row.applicant_id,
    email: row.email,
    firstName: row.first_name,
    targetGame: row.target_game,
    targetStartedAt: new Date(row.target_started_at).toISOString(),
    passed: row.target_status === 'passed'
  }));
}

async function main() {
  const connection = await mysql.createConnection({host:process.env.DATABASE_HOST || 'mysql',
    port:Number(process.env.DATABASE_PORT || 3306), user:process.env.DATABASE_USER,
    password:process.env.DATABASE_PASSWORD, database:process.env.DATABASE_NAME,
    timezone:'Z', connectTimeout:10000});
  try {
    await connection.query("SET time_zone = '+00:00'");
    await connection.query('SET TRANSACTION READ ONLY');
    await connection.beginTransaction();
    process.stdout.write(JSON.stringify(await read(connection)));
    await connection.rollback();
  } finally { await connection.end(); }
}

if (require.main === module || !module.parent) main().catch(() => {
  process.stderr.write('apply_followup_read_failed\n'); process.exitCode=1;
});
module.exports = {read};
