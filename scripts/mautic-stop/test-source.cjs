// Append to read-activity.cjs before its CLI invocation; use isolated TEMPORARY tables.
(async () => {
 const assert=require('node:assert/strict');
 const c=await mysql.createConnection({host:process.env.DATABASE_HOST||'mysql',port:Number(process.env.DATABASE_PORT||3306),user:process.env.DATABASE_USER,password:process.env.DATABASE_PASSWORD,database:process.env.DATABASE_NAME,timezone:'Z'});
 try {
  await c.query("SET time_zone = '+00:00'");
  await c.query('CREATE TEMPORARY TABLE applicants (id VARCHAR(36), email VARCHAR(255), role VARCHAR(20))');
  for(const table of ['gameone_sessions','gameone_command_logs','gametwo_sessions','gametwo_action_logs'])
   await c.query(`CREATE TEMPORARY TABLE ${table} (applicant_id VARCHAR(36), created_at TIMESTAMP)`);
  await c.query('CREATE TEMPORARY TABLE applicant_step_status (applicant_id VARCHAR(36), updated_at TIMESTAMP, last_transition_source VARCHAR(20), last_transition_by VARCHAR(36), is_admin_override INT)');
  await c.query("INSERT INTO applicants VALUES ('a','fixture@example.invalid','applicant')");
  const candidate={contactId:42,email:'fixture@example.invalid',since:'2026-09-07T12:00:00Z'};
  await c.query("INSERT INTO gameone_sessions VALUES ('a','2026-09-06 12:00:00')");
  assert.deepEqual(await readActivity([candidate],c),[]);
  await c.query("INSERT INTO applicant_step_status VALUES ('a','2026-09-07 13:00:00','admin','admin-id',1)");
  assert.deepEqual(await readActivity([candidate],c),[]);
  await c.query("INSERT INTO gameone_command_logs VALUES ('a','2026-09-07 12:01:00')");
  assert.deepEqual(await readActivity([candidate],c),[{contactId:42,applicantId:'a',startedAt:'2026-09-07T12:01:00.000Z'}]);
  assert.deepEqual(await readActivity([{...candidate,applicantId:'different-id'}],c),[]);
  assert.deepEqual(await readActivity([{...candidate,email:'missing@example.invalid'}],c),[]);
  await c.query('DELETE FROM gameone_command_logs');
  await c.query("INSERT INTO applicant_step_status VALUES ('a','2026-09-07 12:02:00','applicant','a',0)");
  assert.equal((await readActivity([candidate],c))[0].startedAt,'2026-09-07T12:02:00.000Z');
  await c.query("INSERT INTO applicants VALUES ('b','fixture@example.invalid','applicant')");
  assert.deepEqual(await readActivity([candidate],c),[]);
  console.log('PASS: old records excluded; admin edits excluded; resumed game activity detected; identity mismatch rejected; missing email ignored; applicant profile progress detected; ambiguous email rejected. Only connection-local temporary fixtures used.');
 }finally{await c.end();}
})().catch(()=>{console.error('source_sql_fixture_test_failed');process.exitCode=1;});
