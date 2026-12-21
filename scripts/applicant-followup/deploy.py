#!/usr/bin/env python3
"""Idempotently create the guarded stalled-applicant campaign. Does not enroll contacts."""
import hashlib, html, json, re, sys
from pathlib import Path
sys.path.insert(0,'/root/1122-mautic-drafts')
from client import API

OUT=Path('/var/lib/1122-applicant-followup/deployment');OUT.mkdir(parents=True,exist_ok=True)
STATE_PATH=OUT/'state.json';STATE=json.loads(STATE_PATH.read_text()) if STATE_PATH.exists() else {}
PUBLISH='--publish' in sys.argv
EMAILS=[
  (2,'Your first lesson at 1122','Observe, understand the pattern, adjust, and try again.',"""Hello {contactfield=firstname|there},

We hope you're doing well.

You already made the first step: you took action and attempted the game.

You may have noticed there are no instructions or guidelines. That is intentional.

The games are simple, but the challenge is to observe, understand the patterns, try, fail, adjust, and try again.

At 1122, multiple attempts are part of learning. Failure is part of learning too. What matters is the result you reach and what you learned along the way.

Your first lessons here are patience, curiosity, persistence, and understanding patterns. No prior technical knowledge is required.

Keep going. What comes next may open new doors for you.

Thomas Edison went through many unsuccessful attempts before developing a practical electric light. Each failed attempt helped move the work forward.

One step that doesn't work is still one step closer to understanding what will.

Best,

1122 Team"""),
  (4,'What did the last attempt teach you?','Failing, understanding why, and changing your approach is learning.',"""Hello {contactfield=firstname|there},

A few days have passed since you started your 1122 application.

Maybe you solved the challenge.

Maybe you are still trying.

Maybe you stopped after a few attempts.

Whatever happened, ask yourself one question:

What did the last attempt teach me?

At 1122, failing and repeating the same thing is not the goal.

Failing, understanding why, changing your approach, and trying again is learning.

You do not need a degree.

You do not need a CV.

You do not need previous technical knowledge.

But you do need the willingness to keep thinking when something does not work immediately.

Go back to your application when you are ready:

https://apply.1122.academy

Best,

1122 Team"""),
  (7,'Do you continue?','One week ago, you decided to start. Now there is another decision.',"""Hello {contactfield=firstname|there},

One week ago, you made the decision to start.

Now there is another decision to make:

Do you continue?

1122 is built around projects, challenges, mistakes, feedback, and progress.

The application already starts introducing you to that way of learning.

You will not always receive exact instructions.

You will sometimes get stuck.

You will sometimes fail.

The important part is what you do next.

Try.
Observe.
Understand.
Change your approach.
Try again.

If you are still interested in joining 1122, finish what you started.

Continue here:

https://apply.1122.academy

Best,

1122 Team""")]

def vals(v): return list(v.values()) if isinstance(v,dict) else v
def save(): STATE_PATH.write_text(json.dumps(STATE,indent=2))
def quote_name(value):
  from urllib.parse import quote
  return quote(value,safe='')
def render(body):
  out=[]
  for para in body.split('\n\n'):
    lines=[]
    for line in para.splitlines():
      e=html.escape(line,quote=False)
      lines.append(f'<a href="{e}" style="color:#2446c7;text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;">{e}</a>' if line.startswith('https://') else e)
    out.append('<p style="margin:0 0 20px;color:#222222;font-size:17px;line-height:1.65;">'+'<br />'.join(lines)+'</p>')
  return ''.join(out)

api=API()
fields=vals(api.call('/api/fields/contact?limit=1000')['fields'])
for alias,label,typ in [('apply_followup_passed_at','Apply follow-up: target passed','datetime'),('apply_followup_game','Apply follow-up: game','text')]:
  found=[f for f in fields if f['alias']==alias]
  if not found: api.call('/api/fields/contact/new','POST',{'label':label,'alias':alias,'type':typ,'group':'professional','isPublished':True,'isPubliclyUpdatable':False,'isVisible':False})

base=api.call('/api/emails/1')['email'];markup=base['customHtml']
start='<tr><td style="padding:28px 24px 32px;">';end='<tr><td style="padding:24px;border-top:'
prefix=markup[:markup.index(start)+len(start)];suffix=markup[markup.index(end):]
records=[]
for day,subject,preheader,body in EMAILS:
  custom=prefix+render(body)+'</td></tr>\n'+suffix
  custom=re.sub(r'<title>.*?</title>','<title>'+html.escape(subject)+'</title>',custom)
  custom=re.sub(r'(mso-hide:all;">).*?(</div>)',lambda m:m[1]+html.escape(preheader)+m[2],custom,count=1)
  payload={k:base.get(k) for k in ['fromAddress','fromName','replyToAddress','useOwnerAsMailer','language']}
  payload.update({'name':f'1122 | Applicant game follow-up | Day {day}','subject':subject,'preheaderText':preheader,'customHtml':custom,
    'plainText':body+'\n\n1122 Academy\nhello@1122.academy\nhttps://1122.academy\n{unsubscribe_text}\n{webview_text}',
    'emailType':'template','template':'','sendToDnc':False,'isPublished':PUBLISH,'publishUp':None,'publishDown':None})
  old=[e for e in vals(api.call('/api/emails?search='+quote_name(payload['name'])+'&limit=10')['emails']) if e['name']==payload['name']]
  email=api.call(f"/api/emails/{old[0]['id']}/edit",'PATCH',payload)['email'] if old else api.call('/api/emails/new','POST',payload)['email']
  records.append({'id':int(email['id']),'day':day,'subject':subject})
STATE['emails']=records;save()
if 'segmentId' not in STATE:
  STATE['segmentId']=int(api.call('/api/segments/new','POST',{'name':'1122 | Applicant game follow-up | automatic','alias':'1122-applicant-game-followup-auto','description':'Empty static source. Applicants are added idempotently by the Apply sync after two days on an unpassed game.','isPublished':True,'isGlobal':True,'isPreferenceCenter':False,'filters':[]})['list']['id']);save()

events=[];nodes=[{'id':'lists','positionX':'350','positionY':'50'}];connections=[]
def add(i,name,typ,cat,props,parent,path='bottom',gap=0,x=350):
  events.append({'id':i,'name':name,'type':typ,'eventType':cat,'order':len(events)+1,'properties':props,'triggerMode':'interval' if gap else 'immediate','triggerInterval':gap,'triggerIntervalUnit':'d',**({'decisionPath':path} if path in ('yes','no') else {})})
  nodes.append({'id':i,'positionX':str(x),'positionY':str(150+len(events)*90)});connections.append({'sourceId':parent,'targetId':i,'anchors':{'source':'leadsource' if parent=='lists' else path,'target':'top'}})
previous='lists'
for n,(rec,gap) in enumerate(zip(records,[0,2,3])):
  guard=f'followup_guard_{n}';send=f'followup_send_{n}'
  add(guard,f"Day {rec['day']} | Target game not passed?",'lead.field_value','condition',{'field':'apply_followup_passed_at','operator':'empty','value':''},previous,'no' if n else 'bottom',gap)
  add(f'followup_exit_{n}','Target game passed | Exit','campaign.addremovelead','action',{'addTo':[],'removeFrom':['this']},guard,'no',x=700)
  add(send,f"Day {rec['day']} | {rec['subject']}",'email.send','action',{'email':rec['id'],'email_type':'marketing','priority':2,'attempts':3},guard,'yes')
  previous=send
payload={'name':'1122 | Applicant game follow-up | Days 2, 4, 7','description':'Automatic follow-up for an applicant who has spent two days on an unpassed Game One or Game Two. One enrollment per applicant/email; no restart. Passing the target game removes the contact and sets a guard checked before each remaining email.','isPublished':PUBLISH,'publishUp':None,'publishDown':None,'allowRestart':False,'lists':[{'id':STATE['segmentId']}],'forms':[],'events':events,'canvasSettings':{'nodes':nodes,'connections':connections}}
if 'campaignId' not in STATE: STATE['campaignId']=int(api.call('/api/campaigns/new','POST',payload)['campaign']['id']);save()
else: api.call(f"/api/campaigns/{STATE['campaignId']}/edit",'PATCH',payload)
campaign=api.call(f"/api/campaigns/{STATE['campaignId']}")['campaign']
assert bool(campaign['isPublished'])==PUBLISH and not campaign['allowRestart'] and len(campaign['events'])==9
(OUT/'verification.json').write_text(json.dumps({'createdAt':__import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat(),'state':STATE,'published':PUBLISH,'eventCount':len(campaign['events']),'emailTemplateSha256':hashlib.sha256(base['customHtml'].encode()).hexdigest(),'contactsEnrolledByDeployment':0},indent=2))
api.close();print(json.dumps(STATE))
