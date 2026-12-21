#!/usr/bin/env python3
"""Add stop fields and guards to the three existing unpublished campaign drafts."""
import json,sys
from pathlib import Path
sys.path.insert(0,'/root/1122-mautic-drafts')
from client import API
root=Path('/var/lib/1122-mautic-stop');root.mkdir(mode=0o700,parents=True,exist_ok=True)
a=API()
fields=a.call('/api/fields/contact?limit=200')['fields'];fields=list(fields.values()) if isinstance(fields,dict) else fields
for alias,label,kind in [('apply_started_at','Apply: activity after campaign enrollment','datetime'),('apply_applicant_id','Apply: applicant ID','text')]:
 found=[x for x in fields if x['alias']==alias]
 if not found:
  r=a.call('/api/fields/contact/new','POST',{'label':label,'alias':alias,'type':kind,'group':'core','isPublished':True,'isPubliclyUpdatable':False,'isListable':True,'isVisible':True,'isRequired':False})
  print('Created field',alias)
 else:assert found[0]['type']==kind
for cid in [1,2,3]:
 c=a.call(f'/api/campaigns/{cid}')['campaign'];assert not c['isPublished']
 if any(e['type']=='lead.field_value' for e in c['events']):
  print('Campaign already has conditions; inspect before configuring',cid);continue
 assert len(c['events'])==7
 backup=root/f'campaign-{cid}-before-guards.json'
 if not backup.exists():backup.write_text(json.dumps(c,indent=2))
 events=[];nodes=[{'id':'lists','positionX':'350','positionY':'50'}];connections=[]
 previous='lists'
 for i,e in enumerate(sorted(c['events'],key=lambda x:x['order'])):
  guard=f'new_guard_{i+1}';emailid=str(e['id'])
  common={'triggerIntervalUnit':'d','triggerDate':None,'triggerHour':None,'triggerRestrictedStartHour':None,'triggerRestrictedStopHour':None,'triggerRestrictedDaysOfWeek':[]}
  events.append({**common,'id':guard,'name':e['name']+' | Application not started?','type':'lead.field_value','eventType':'condition','order':i*2+1,'properties':{'field':'apply_started_at','operator':'empty','value':''},'triggerMode':e['triggerMode'],'triggerInterval':e['triggerInterval']})
  events.append({**common,'id':e['id'],'name':e['name'],'type':'email.send','eventType':'action','order':i*2+2,'properties':e['properties'],'triggerMode':'immediate','triggerInterval':0,'decisionPath':'yes'})
  nodes.extend([{'id':guard,'positionX':'350','positionY':str(200+i*300)},{'id':emailid,'positionX':'350','positionY':str(350+i*300)}])
  connections.extend([{'sourceId':previous,'targetId':guard,'anchors':{'source':'leadsource' if i==0 else 'bottom','target':'top'}},{'sourceId':guard,'targetId':emailid,'anchors':{'source':'yes','target':'top'}}])
  previous=emailid
 payload={'isPublished':False,'publishUp':None,'publishDown':None,'allowRestart':False,
 'description':'Shared 7-email sequence: Days 0, 2, 4, 7, 10, 13, 16. Each email requires an empty apply_started_at field. Apply activity sync removes contacts from campaigns 1/2/3; stop guards prevent future emails. Audience validation and launch approval remain required.',
 'lists':[{'id':x['id']} for x in c['lists']],'forms':[], 'events':events,'canvasSettings':{'nodes':nodes,'connections':connections}}
 r=a.call(f'/api/campaigns/{cid}/edit','PATCH',payload)['campaign']
 ev=sorted(r['events'],key=lambda x:x['order']);assert len(ev)==14
 for i in range(7):
  guard,email=ev[i*2:i*2+2]
  assert guard['properties']=={'field':'apply_started_at','operator':'empty','value':''}
  assert email['decisionPath']=='yes' and email['parent']['id']==guard['id']
  assert guard['triggerInterval']==[0,2,2,3,3,3,3][i]
  assert (guard.get('parent') or {}).get('id')==(None if i==0 else ev[i*2-1]['id'])
 assert not r['isPublished'];(root/f'campaign-{cid}-with-guards.json').write_text(json.dumps(r,indent=2))
 print('Verified campaign',cid,'7 guarded emails, original timing retained, unpublished')
a.close()
