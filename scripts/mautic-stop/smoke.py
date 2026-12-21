#!/usr/bin/env python3
"""Isolated Mautic membership test; never publishes or sends; retains a DNC audit contact."""
import datetime as dt,json,tempfile
from pathlib import Path
from worker import API,Store,CAMPAIGNS,cycle,objects,iso,memberships
api=API('/root/1122-mautic-drafts/api.php')
try:
 for cid in CAMPAIGNS:assert not api.call(f'/api/campaigns/{cid}')['campaign']['isPublished']
 existing=api.call('/api/contacts?search=email%3Amautic-stop-test%40example.invalid&limit=10')
 test=[c for c in objects(existing['contacts']) if c['fields']['all']['email']=='mautic-stop-test@example.invalid']
 if test:contact=test[0]
 else:contact=api.call('/api/contacts/new','POST',{'email':'mautic-stop-test@example.invalid','firstname':'AUTOMATION TEST','lastname':'Mautic stop — do not send','tags':['mautic-stop-integration-test'],'doNotContact':[{'channel':'email','reason':3,'comments':'Isolated automation test; never send'}]})['contact']
 cid=contact['id'];assert contact['doNotContact']
 api.call(f'/api/contacts/{cid}/edit','PATCH',{'apply_started_at':None,'apply_applicant_id':None})
 for campaign in CAMPAIGNS:
  api.call(f'/api/campaigns/{campaign}/contact/{cid}/add','POST',{'isPublished':False})
 assert set(memberships(api))=={cid},'Do not run this test alongside real campaign recipients'
 with tempfile.TemporaryDirectory() as folder:
  store=Store(folder+'/state.sqlite3')
  event_time=iso(dt.datetime.now(dt.timezone.utc))
  def fixture(rows):
   assert len(rows)==1 and rows[0]['contactId']==cid
   return [{'contactId':cid,'applicantId':'00000000-0000-4000-8000-000000000001','startedAt':event_time}]
  cycle(api,store,fixture)
  assert not memberships(api)
  saved=api.call(f'/api/contacts/{cid}')['contact']
  assert saved['fields']['all']['apply_started_at'] and saved['doNotContact']
  # Explicitly re-add only the isolated contact; worker must remove it again.
  for campaign in CAMPAIGNS:api.call(f'/api/campaigns/{campaign}/contact/{cid}/add','POST',{'isPublished':False})
  cycle(api,store,lambda rows:(_ for _ in ()).throw(AssertionError('Stopped contact queried Apply')))
  assert not memberships(api)
  store.db.close()
 emails=objects(api.call('/api/emails?limit=100')['emails'])
 assert all(not e['isPublished'] and e['sentCount']==0 for e in emails)
 evidence={'verifiedAt':iso(dt.datetime.now(dt.timezone.utc)),'testContactId':cid,'testContactDoNotContact':True,'allThreeCampaignRemovals':True,'stopTimestampReadback':True,'reentryRemovedAgain':True,'activeCampaignMembersAfterTest':0,'allEmailsUnpublished':True,'emailsSent':0,'sourceTest':'separate MySQL temporary-fixture test; this test injects a synthetic activity signal','queuedSendTest':'No send or campaign-trigger command executed. Mautic Remover and unscheduleEvents source inspected; scheduled-event cancellation is native to removal. Messages already handed to transport cannot be recalled.'}
 Path('/var/lib/1122-mautic-stop/smoke-result.json').write_text(json.dumps(evidence,indent=2));print(json.dumps(evidence))
finally:api.close()
