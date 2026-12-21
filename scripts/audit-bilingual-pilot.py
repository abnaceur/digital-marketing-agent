"""Read-only audience audit. Private evidence; aggregate console output only."""
import json, subprocess, os, shlex
from pathlib import Path
os.umask(0o077)
root=Path('/var/lib/1122-mautic-email-templates/bilingual-pilot-20260927')
root.mkdir(parents=True,exist_ok=True)
php=r'''<?php
ini_set('display_errors','0');try{$parameters=[];require '/var/www/html/config/local.php';$p=$parameters;$db=new PDO('mysql:host='.$p['db_host'].';dbname='.$p['db_name'],$p['db_user'],$p['db_password']);unset($parameters,$p);
$sent=array_fill_keys($db->query('SELECT DISTINCT LOWER(TRIM(l.email)) FROM email_stats s JOIN leads l ON l.id=s.lead_id')->fetchAll(PDO::FETCH_COLUMN),true);
$dnc=array_fill_keys($db->query("SELECT DISTINCT lead_id FROM lead_donotcontact WHERE channel='email'")->fetchAll(PDO::FETCH_COLUMN),true);
$members=array_fill_keys($db->query('SELECT DISTINCT lead_id FROM campaign_leads')->fetchAll(PDO::FETCH_COLUMN),true);
$counts=[];foreach($db->query('SELECT LOWER(TRIM(email)) email,COUNT(*) n FROM leads GROUP BY LOWER(TRIM(email))')->fetchAll(PDO::FETCH_ASSOC) as $r){$counts[$r['email']]=$r['n'];}
$q="SELECT l.leadlist_id segment,l.lead_id id,LOWER(TRIM(c.email)) email,c.apply_started_at
FROM lead_lists_leads l JOIN leads c ON c.id=l.lead_id WHERE l.leadlist_id IN (10,11) AND l.manually_removed=0 AND NOT EXISTS(SELECT 1 FROM campaign_leads m WHERE m.lead_id=c.id AND m.campaign_id=CASE l.leadlist_id WHEN 10 THEN 6 ELSE 7 END)";
$rows=$db->query($q)->fetchAll(PDO::FETCH_ASSOC);foreach($rows as &$r){$r['validSyntax']=(bool)filter_var($r['email'],FILTER_VALIDATE_EMAIL);$r['dnc']=isset($dnc[$r['id']]);$r['prior_send']=isset($sent[$r['email']]);$r['prior_membership']=isset($members[$r['id']]);$r['duplicate_count']=$counts[$r['email']]??0;}echo json_encode($rows);
}catch(Throwable $e){fwrite(STDERR,'audience_audit_failed');exit(1);}'''
r=subprocess.run(['docker','exec','-i','1122-mautic-web-1','php'],input=php,text=True,capture_output=True,check=True)
rows=json.loads(r.stdout)
node=r'''const mysql=require('mysql2/promise');(async()=>{let s='';for await(const c of process.stdin)s+=c;const emails=JSON.parse(s);const db=await mysql.createConnection({host:process.env.DATABASE_HOST||'mysql',port:Number(process.env.DATABASE_PORT||3306),user:process.env.DATABASE_USER,password:process.env.DATABASE_PASSWORD,database:process.env.DATABASE_NAME,timezone:'Z'});try{await db.query('SET TRANSACTION READ ONLY');await db.beginTransaction();const found=[];for(let i=0;i<emails.length;i+=200){const batch=emails.slice(i,i+200);const [rows]=await db.query('SELECT DISTINCT LOWER(TRIM(email)) email FROM applicants WHERE LOWER(TRIM(email)) IN ('+batch.map(()=>'?').join(',')+')',batch);found.push(...rows.map(x=>x.email))}await db.rollback();process.stdout.write(JSON.stringify(found))}finally{await db.end()}})().catch(()=>{process.stderr.write('apply_audit_failed');process.exit(1)})'''
remote='docker exec -i 1122-apply-production-apply-server-1 node -e '+shlex.quote(node)
r=subprocess.run(['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=10','root@187.77.100.6',remote],input=json.dumps([r['email'] for r in rows]),text=True,capture_output=True,check=True,timeout=120)
matched=set(json.loads(r.stdout))
summary={}
for row in rows:
    reasons=[]
    for key in ['dnc','prior_send','prior_membership']:
        if int(row[key]):reasons.append(key)
    if row['apply_started_at'] or row['email'] in matched:reasons.append('existing_application')
    if not row['validSyntax']:reasons.append('invalid_syntax')
    if int(row['duplicate_count'])>1:reasons.append('duplicate_identity')
    row['exclusions']=reasons
    key=str(row['segment']);s=summary.setdefault(key,{'remaining':0,'eligible':0,'excluded':0,'reasons':{}})
    s['remaining']+=1;s['excluded' if reasons else 'eligible']+=1
    for reason in reasons:s['reasons'][reason]=s['reasons'].get(reason,0)+1
(root/'audit.json').write_text(json.dumps(rows))
(root/'summary.json').write_text(json.dumps(summary,indent=2))
print(json.dumps(summary,indent=2))
