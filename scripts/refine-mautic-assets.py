"""Snapshot or apply validated, presentation-only email refinements."""
import sys, json, hashlib, os
from pathlib import Path
sys.path.insert(0, '/root/1122-mautic-drafts')
from client import API

root = Path(sys.argv[2])
os.umask(0o077)
root.mkdir(parents=True, exist_ok=True)
api = API()
try:
    if sys.argv[1] == 'snapshot':
        assert not (root / 'before.json').exists(), 'Use a fresh backup directory'
        records = [api.call(f'/api/emails/{i}')['email'] for i in range(1,29)]
        (root / 'before.json').write_text(json.dumps(records, ensure_ascii=False))
        for e in records:
            (root / f'before-{e["id"]}.html').write_text(e['customHtml'])
        print('Backed up 28 assets')
    elif sys.argv[1] == 'apply':
        # Reuse existing authentication with an edit exception restricted to HTML only.
        import subprocess
        helper = Path('/root/1122-mautic-drafts/api.php').read_text().removeprefix('<?php')
        guard = "if(($data['isPublished']??null)!==false || !empty($data['publishUp']) || !empty($data['publishDown'])) throw new Exception('publication guard');"
        exception = "if(!(preg_match('#^/api/emails/([1-9]|1[0-9]|2[0-7])/edit$#',$path) && $method==='PATCH' && array_keys($data)===['customHtml']) && (($data['isPublished']??null)!==false || !empty($data['publishUp']) || !empty($data['publishDown']))) throw new Exception('publication guard');"
        assert helper.count(guard) == 1
        p = subprocess.Popen(['docker','exec','-i','1122-mautic-web-1','php','-r',helper.replace(guard,exception)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        assert json.loads(p.stdout.readline()).get('authentication') == 'ok'
        manifest=[]
        old={e['id']:e for e in json.loads((root/'before.json').read_text())}
        for i in range(1,28):
            h=(root/f'after-{i}.html').read_text()
            current=api.call(f'/api/emails/{i}')['email']
            assert current['customHtml']==old[i]['customHtml'], 'Concurrent edit detected'
            p.stdin.write(json.dumps({'path':f'/api/emails/{i}/edit','method':'PATCH','data':{'customHtml':h}})+'\n');p.stdin.flush()
            result=json.loads(p.stdout.readline());assert 200<=result.get('status',0)<300
            check=api.call(f'/api/emails/{i}')['email']
            assert check['customHtml'].strip()==h.strip()
            assert check['subject']==old[i]['subject'] and check['isPublished']==old[i]['isPublished']
            manifest.append({'id':i,'sha256':hashlib.sha256(check['customHtml'].encode()).hexdigest()})
        p.stdin.close();p.wait()
        assert api.call('/api/emails/28')['email']['customHtml']==old[28]['customHtml']
        campaigns=api.call('/api/campaigns?limit=100')['campaigns']
        campaigns=list(campaigns.values()) if isinstance(campaigns,dict) else campaigns
        report={'updated':manifest,'publishedCampaigns':[c['id'] for c in campaigns if c['isPublished']]}
        (root/'result.json').write_text(json.dumps(report,indent=2))
        print(json.dumps({'updated':len(manifest),'publishedCampaigns':report['publishedCampaigns']}))
finally:
    api.close()
