#!/usr/bin/env python3
"""Reconcile committed Apply activity with Mautic campaign membership; never send."""
import argparse, datetime as dt, fcntl, json, logging, os, selectors, shlex, sqlite3, subprocess, time
from pathlib import Path

UTC=dt.timezone.utc
CAMPAIGNS=(1,2,3,4,5,6,7,8,10,11)
STOP_FIELD='apply_started_at'
ID_FIELD='apply_applicant_id'

def instant(value):
    parsed=dt.datetime.fromisoformat(str(value).replace('Z','+00:00'))
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)
def iso(value): return instant(value).isoformat(timespec='seconds').replace('+00:00','Z')
def objects(value): return list(value.values()) if isinstance(value,dict) else value

class API:
    """Reuse the deployment's existing auth helper; tokens stay in process memory."""
    def __init__(self, helper):
        code=Path(helper).read_text().removeprefix('<?php')
        self.p=subprocess.Popen(['docker','exec','-i','1122-mautic-web-1','php','-r',code],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        if self.receive().get('authentication')!='ok': raise RuntimeError('mautic_auth_failed')
    def receive(self):
        with selectors.DefaultSelector() as s:
            s.register(self.p.stdout,selectors.EVENT_READ)
            if not s.select(75): self.close(); raise RuntimeError('mautic_timeout')
        return json.loads(self.p.stdout.readline())
    def call(self,path,method='GET',data=None):
        self.p.stdin.write(json.dumps({'path':path,'method':method,'data':data})+'\n');self.p.stdin.flush()
        r=self.receive()
        if not 200<=r.get('status',0)<300: raise RuntimeError('mautic_request_failed')
        return r['body']
    def close(self):
        if self.p.poll() is None:
            self.p.terminate()
            try:self.p.wait(timeout=3)
            except subprocess.TimeoutExpired:self.p.kill();self.p.wait()

class Store:
    def __init__(self,path):
        self.db=sqlite3.connect(path)
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS stops (
          contact_id INTEGER PRIMARY KEY, applicant_id TEXT, started_at TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0, next_attempt REAL NOT NULL DEFAULT 0,
          delivered_at TEXT, last_error TEXT);
          CREATE TABLE IF NOT EXISTS health (id INTEGER PRIMARY KEY CHECK(id=1), last_success TEXT);
        ''')
    def enqueue(self,contact_id,applicant_id,started_at):
        self.db.execute('INSERT OR IGNORE INTO stops(contact_id,applicant_id,started_at) VALUES(?,?,?)',(contact_id,applicant_id,iso(started_at)));self.db.commit()
    def due(self):
        return self.db.execute('SELECT contact_id,applicant_id,started_at,attempts FROM stops WHERE delivered_at IS NULL AND next_attempt<=?',(time.time(),)).fetchall()
    def failed(self,cid,attempt):
        self.db.execute("UPDATE stops SET attempts=attempts+1,next_attempt=?,last_error='mautic_delivery_failed' WHERE contact_id=?",(time.time()+min(300,2**min(attempt+1,8)),cid));self.db.commit()
    def delivered(self,cid):
        self.db.execute('UPDATE stops SET delivered_at=?,last_error=NULL WHERE contact_id=?',(iso(dt.datetime.now(UTC)),cid));self.db.commit()

def memberships(api):
    found={}
    for campaign in CAMPAIGNS:
        start=0
        while True:
            r=api.call(f'/api/campaigns/{campaign}/contacts?limit=500&start={start}')
            rows=objects(r['contacts'])
            for row in rows:
                if int(row.get('manually_removed',0)): continue
                cid=int(row['lead_id']);added=iso(row['date_added'])
                if cid not in found or added<found[cid]: found[cid]=added
            start+=len(rows)
            if start>=int(r['total']):break
            if not rows:raise RuntimeError('incomplete_memberships')
    return found

def candidate(c,cid,since):
    fields=c['fields']['all'];email=(fields.get('email') or '').strip().lower()
    if fields.get(STOP_FIELD):return None,fields
    if not email:return None,fields
    return {'contactId':cid,'email':email,'applicantId':fields.get(ID_FIELD),'since':since},fields

def source(candidates):
    if not candidates:return []
    code=Path(__file__).with_name('read-activity.cjs').read_text()
    remote='docker exec -i 1122-apply-production-apply-server-1 node -e '+shlex.quote(code)
    p=subprocess.run(['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=10',
                      'root@187.77.100.6',remote],input=json.dumps(candidates),text=True,capture_output=True,timeout=90)
    if p.returncode:raise RuntimeError('apply_activity_read_failed')
    rows=json.loads(p.stdout); expected={x['contactId']:x for x in candidates}
    for row in rows:
        c=expected.get(row['contactId'])
        if not c or not row.get('applicantId') or instant(row['startedAt'])<instant(c['since']):raise RuntimeError('invalid_activity_response')
    return rows

def deliver(api,contact_id,applicant_id,started_at):
    payload={STOP_FIELD:instant(started_at).strftime('%Y-%m-%d %H:%M:%S')}
    if applicant_id:payload[ID_FIELD]=applicant_id
    api.call(f'/api/contacts/{contact_id}/edit','PATCH',payload)
    for cid in CAMPAIGNS:
        # Existing helper's publication guard requires false; membership endpoint ignores it.
        r=api.call(f'/api/campaigns/{cid}/contact/{contact_id}/remove','POST',{'isPublished':False})
        if not r.get('success'):raise RuntimeError('campaign_remove_failed')

def cycle(api,store,read_source=source):
    # Retry saved events even when Apply is temporarily unavailable.
    def flush():
        for cid,aid,started,attempt in store.due():
            try:deliver(api,cid,aid,started);store.delivered(cid);logging.info('stop_delivered contact_id=%s',cid)
            except Exception:store.failed(cid,attempt);logging.warning('stop_retry_pending contact_id=%s',cid)
    flush()
    active=memberships(api);batch=[];seen=set();start=0
    # Process each page immediately. Retaining full contact payloads for every
    # active member grows without bound and previously exhausted MemoryMax.
    while active and not set(active).issubset(seen):
        response=api.call(f'/api/contacts?limit=500&start={start}&orderBy=id&orderByDir=ASC')
        rows=objects(response['contacts'])
        for contact in rows:
            cid=int(contact['id'])
            if cid not in active:continue
            seen.add(cid)
            c,fields=candidate(contact,cid,active[cid])
            if fields.get(STOP_FIELD):
                store.enqueue(cid,fields.get(ID_FIELD),fields[STOP_FIELD])
                # A manually re-added contact must be removed again, even if previously delivered.
                store.db.execute('UPDATE stops SET delivered_at=NULL,next_attempt=0 WHERE contact_id=?',(cid,));store.db.commit()
            elif c:batch.append(c)
        start+=len(rows)
        if start>=int(response['total']):break
        if not rows:raise RuntimeError('incomplete_contacts')
    if set(active)!=seen:raise RuntimeError('missing_active_contact')
    for offset in range(0,len(batch),100):
        for event in read_source(batch[offset:offset+100]):
            store.enqueue(event['contactId'],event['applicantId'],event['startedAt'])
    flush()
    store.db.execute('INSERT OR REPLACE INTO health VALUES(1,?)',(iso(dt.datetime.now(UTC)),));store.db.commit()
    logging.info('sync_complete active_contacts=%s pending_stops=%s',len(active),store.db.execute('SELECT count(*) FROM stops WHERE delivered_at IS NULL').fetchone()[0])

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--once',action='store_true');args=parser.parse_args()
    state=Path(os.environ.get('MAUTIC_STOP_STATE','/var/lib/1122-mautic-stop'));state.mkdir(parents=True,exist_ok=True)
    os.umask(0o077)
    lock=open(state/'worker.lock','w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    logging.basicConfig(level=logging.INFO,format='%(asctime)s %(levelname)s %(message)s')
    store=Store(state/'state.sqlite3');api=None;born=0
    while True:
        try:
            if api is None or time.monotonic()-born>1800:
                if api:api.close()
                api=API(os.environ.get('MAUTIC_API_HELPER','/root/1122-mautic-drafts/api.php'));born=time.monotonic()
            cycle(api,store)
        except Exception:
            logging.error('sync_failed; will retry; sensitive details suppressed')
            if api:api.close();api=None
            if args.once:raise SystemExit(1)
        if args.once:
            if api:api.close()
            break
        time.sleep(10)
if __name__=='__main__':main()
