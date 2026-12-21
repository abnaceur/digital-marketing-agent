#!/usr/bin/env python3
"""Enroll stalled Apply applicants in one Mautic sequence and stop it on target-game pass."""
import datetime as dt, hashlib, json, logging, os, selectors, shlex, sqlite3, subprocess, time
from pathlib import Path
from urllib.parse import quote

CAMPAIGN_ID=int(os.environ.get('APPLY_FOLLOWUP_CAMPAIGN_ID','0'))
PASS_FIELD='apply_followup_passed_at'
GAME_FIELD='apply_followup_game'
UTC=dt.timezone.utc

def iso(value=None):
    value=value or dt.datetime.now(UTC)
    if isinstance(value,str): value=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
    return value.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')
def objects(value): return list(value.values()) if isinstance(value,dict) else value
def email_hash(email): return hashlib.sha256(email.strip().lower().encode()).hexdigest()

class API:
    def __init__(self,helper):
        code=Path(helper).read_text().removeprefix('<?php')
        guard="if(($data['isPublished']??null)!==false || !empty($data['publishUp']) || !empty($data['publishDown'])) throw new Exception('publication guard');"
        scoped="if(!preg_match('#^/api/campaigns/"+str(CAMPAIGN_ID)+"/contact/[0-9]+/(add|remove)$#',$path) && (($data['isPublished']??null)!==false || !empty($data['publishUp']) || !empty($data['publishDown']))) throw new Exception('publication guard');"
        if code.count(guard)!=1: raise RuntimeError('api_guard_not_found')
        code=code.replace(guard,scoped)
        self.p=subprocess.Popen(['docker','exec','-i','1122-mautic-web-1','php','-r',code],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        if self.receive().get('authentication')!='ok': raise RuntimeError('mautic_auth_failed')
    def receive(self):
        with selectors.DefaultSelector() as s:
            s.register(self.p.stdout,selectors.EVENT_READ)
            if not s.select(75): raise RuntimeError('mautic_timeout')
        return json.loads(self.p.stdout.readline())
    def call(self,path,method='GET',data=None):
        self.p.stdin.write(json.dumps({'path':path,'method':method,'data':data})+'\n');self.p.stdin.flush();r=self.receive()
        if not 200<=r.get('status',0)<300: raise RuntimeError(f"mautic_request_failed_{r.get('status',0)}")
        return r['body']
    def close(self):
        if self.p.poll() is None:self.p.terminate();self.p.wait(timeout=3)

class Store:
    def __init__(self,path):
        self.db=sqlite3.connect(path);self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS enrollments(
          applicant_id TEXT PRIMARY KEY,email_hash TEXT NOT NULL UNIQUE,contact_id INTEGER,
          target_game TEXT NOT NULL,target_started_at TEXT NOT NULL,enrolled_at TEXT,stopped_at TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,next_attempt REAL NOT NULL DEFAULT 0,last_error TEXT);
          CREATE TABLE IF NOT EXISTS health(id INTEGER PRIMARY KEY CHECK(id=1),last_success TEXT);''')
        columns={row[1] for row in self.db.execute('PRAGMA table_info(enrollments)')}
        if 'rejected_at' not in columns:self.db.execute('ALTER TABLE enrollments ADD COLUMN rejected_at TEXT')
        self.db.commit()
    def see(self,row):
        self.db.execute('''INSERT OR IGNORE INTO enrollments(applicant_id,email_hash,target_game,target_started_at)
          VALUES(?,?,?,?)''',(row['applicantId'],email_hash(row['email']),row['targetGame'],row['targetStartedAt']));self.db.commit()
    def pending(self):
        return self.db.execute('SELECT applicant_id,target_game,target_started_at FROM enrollments WHERE enrolled_at IS NULL AND rejected_at IS NULL AND next_attempt<=?',(time.time(),)).fetchall()
    def active(self): return self.db.execute('SELECT applicant_id,contact_id,target_game FROM enrollments WHERE enrolled_at IS NOT NULL AND stopped_at IS NULL').fetchall()
    def enrolled(self,aid,cid): self.db.execute('UPDATE enrollments SET contact_id=?,enrolled_at=?,last_error=NULL WHERE applicant_id=?',(cid,iso(),aid));self.db.commit()
    def stopped(self,aid): self.db.execute('UPDATE enrollments SET stopped_at=?,last_error=NULL WHERE applicant_id=?',(iso(),aid));self.db.commit()
    def fail(self,aid): self.db.execute("UPDATE enrollments SET attempts=attempts+1,next_attempt=?,last_error='sync_failed' WHERE applicant_id=?",(time.time()+300,aid));self.db.commit()
    def reject(self,aid): self.db.execute("UPDATE enrollments SET rejected_at=?,last_error='mautic_rejected_contact' WHERE applicant_id=?",(iso(),aid));self.db.commit()
    def healthy(self): self.db.execute('INSERT INTO health(id,last_success) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_success=excluded.last_success',(iso(),));self.db.commit()

def source():
    code=Path(__file__).with_name('read-candidates.cjs').read_text()
    remote='docker exec -i 1122-apply-production-apply-server-1 node -e '+shlex.quote(code)
    p=subprocess.run(['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=10','root@187.77.100.6',remote],capture_output=True,text=True,timeout=75)
    if p.returncode: raise RuntimeError('apply_read_failed')
    rows=json.loads(p.stdout)
    if not isinstance(rows,list) or len(rows)>100000: raise RuntimeError('invalid_apply_response')
    return rows

def contact(api,email):
    result=api.call('/api/contacts?search=email%3A'+quote(email,safe='')+'&limit=2')
    exact=[c for c in objects(result['contacts']) if (c['fields']['all'].get('email') or '').strip().lower()==email]
    if len(exact)>1: raise RuntimeError('ambiguous_contact')
    return exact[0] if exact else None

def enroll(api,row):
    existing=contact(api,row['email'])
    payload={'email':row['email'],GAME_FIELD:row['targetGame'],PASS_FIELD:None}
    if row.get('firstName'): payload['firstname']=row['firstName']
    if existing:
        cid=int(existing['id']);api.call(f'/api/contacts/{cid}/edit','PATCH',payload)
    else: cid=int(api.call('/api/contacts/new','POST',payload)['contact']['id'])
    api.call(f'/api/campaigns/{CAMPAIGN_ID}/contact/{cid}/add','POST')
    return cid

def stop(api,cid):
    api.call(f'/api/contacts/{cid}/edit','PATCH',{PASS_FIELD:iso()})
    api.call(f'/api/campaigns/{CAMPAIGN_ID}/contact/{cid}/remove','POST')

def cycle(api,store,rows):
    by_id={r['applicantId']:r for r in rows}
    for row in rows: store.see(row)
    for aid,game,_ in store.pending():
        row=by_id.get(aid)
        if not row or row['targetGame']!=game: continue
        try: store.enrolled(aid,enroll(api,row))
        except RuntimeError as exc:
            if str(exc)=='mautic_request_failed_400': store.reject(aid);logging.warning('contact_rejected applicant_hash=%s',hashlib.sha256(aid.encode()).hexdigest()[:12])
            else: store.fail(aid);logging.exception('enrollment_failed applicant_hash=%s',hashlib.sha256(aid.encode()).hexdigest()[:12])
        except Exception: store.fail(aid);logging.exception('enrollment_failed applicant_hash=%s',hashlib.sha256(aid.encode()).hexdigest()[:12])
    for aid,cid,game in store.active():
        row=by_id.get(aid)
        if row and row['targetGame']==game: continue
        try: stop(api,cid);store.stopped(aid)
        except Exception: store.fail(aid);logging.exception('stop_failed applicant_hash=%s',hashlib.sha256(aid.encode()).hexdigest()[:12])
    store.healthy()

def main():
    if not CAMPAIGN_ID: raise RuntimeError('missing_campaign_id')
    root=Path(os.environ.get('APPLY_FOLLOWUP_STATE','/var/lib/1122-applicant-followup'));root.mkdir(parents=True,exist_ok=True)
    logging.basicConfig(level=logging.INFO,format='%(asctime)s %(levelname)s %(message)s')
    store=Store(root/'state.db')
    while True:
        api=None
        try: api=API(os.environ.get('MAUTIC_API_HELPER','/root/1122-mautic-drafts/api.php'));cycle(api,store,source())
        except Exception: logging.exception('cycle_failed')
        finally:
            if api: api.close()
        time.sleep(60)
if __name__=='__main__':main()
