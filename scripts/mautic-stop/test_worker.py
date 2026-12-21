import datetime as dt
import tempfile
import unittest
from unittest.mock import patch
from worker import CAMPAIGNS, Store, cycle, deliver, memberships, instant

class FakeAPI:
    def __init__(self, stopped=None):
        self.active={cid:True for cid in CAMPAIGNS};self.calls=[];self.stop=stopped;self.fail=None
    def call(self,path,method='GET',data=None):
        self.calls.append((path,method,data))
        if self.fail and self.fail in path:raise RuntimeError('temporary_failure')
        if path.startswith('/api/campaigns/') and '/contacts?' in path:
            cid=int(path.split('/')[3]);rows=[{'lead_id':'42','date_added':'2026-09-07 12:00:00','manually_removed':int(not self.active[cid])}]
            return {'total':'1','contacts':rows}
        if path.startswith('/api/contacts?'):return {'total':1,'contacts':{'42':{'id':42,'fields':{'all':{'email':'TEST@example.invalid','apply_started_at':self.stop,'apply_applicant_id':None}}}}}
        if path=='/api/contacts/42/edit':self.stop=data['apply_started_at'];return {'contact':{}}
        if '/remove' in path:
            if '/campaigns/' in path:self.active[int(path.split('/')[3])]=False
            return {'success':1}
        raise AssertionError(path)

class WorkerTests(unittest.TestCase):
    def setUp(self):self.temp=tempfile.TemporaryDirectory();self.store=Store(self.temp.name+'/state.db')
    def tearDown(self):self.store.db.close();self.temp.cleanup()
    def test_new_activity_stops_every_campaign(self):
        api=FakeAPI()
        def source(rows):
            self.assertEqual(rows[0]['since'],'2026-09-07T12:00:00Z');self.assertEqual(rows[0]['email'],'test@example.invalid')
            return [{'contactId':42,'applicantId':'applicant-1','startedAt':'2026-09-07T12:01:00Z'}]
        cycle(api,self.store,source)
        self.assertFalse(any(api.active.values()));self.assertEqual(len([x for x in api.calls if '/remove' in x[0]]),len(CAMPAIGNS))
        self.assertEqual(self.store.due(),[])
    def test_applicant_invitation_only_membership_is_stopped(self):
        self.assertIn(6, CAMPAIGNS)
        api=FakeAPI();api.active={cid:cid==6 for cid in CAMPAIGNS}
        self.assertEqual(set(memberships(api)), {42})
        cycle(api,self.store,lambda rows:[{'contactId':42,'applicantId':'a','startedAt':'2026-09-07T12:01:00Z'}])
        self.assertFalse(api.active[6])
        self.assertTrue(any('/campaigns/6/contact/42/remove' in p for p,m,d in api.calls))
    def test_french_invitation_only_membership_is_stopped(self):
        self.assertIn(7, CAMPAIGNS)
        api=FakeAPI();api.active={cid:cid==7 for cid in CAMPAIGNS}
        cycle(api,self.store,lambda rows:[{'contactId':42,'applicantId':'a','startedAt':'2026-09-07T12:01:00Z'}])
        self.assertFalse(api.active[7])
        self.assertTrue(any('/campaigns/7/contact/42/remove' in p for p,m,d in api.calls))
    def test_new_prospect_only_membership_is_stopped(self):
        self.assertIn(8, CAMPAIGNS)
        api=FakeAPI();api.active={cid:cid==8 for cid in CAMPAIGNS}
        cycle(api,self.store,lambda rows:[{'contactId':42,'applicantId':'a','startedAt':'2026-09-17T10:00:00Z'}])
        self.assertFalse(api.active[8])
        self.assertTrue(any('/campaigns/8/contact/42/remove' in p for p,m,d in api.calls))
    def test_second_batch_only_membership_is_stopped(self):
        self.assertIn(10, CAMPAIGNS)
        api=FakeAPI();api.active={cid:cid==10 for cid in CAMPAIGNS}
        cycle(api,self.store,lambda rows:[{'contactId':42,'applicantId':'a','startedAt':'2026-09-29T05:00:00Z'}])
        self.assertFalse(api.active[10])
        self.assertTrue(any('/campaigns/10/contact/42/remove' in p for p,m,d in api.calls))
    def test_contact_pagination_uses_stable_id_order(self):
        api=FakeAPI();cycle(api,self.store,lambda rows:[])
        pages=[p for p,m,d in api.calls if p.startswith('/api/contacts?')]
        self.assertTrue(pages)
        self.assertTrue(all('orderBy=id&orderByDir=ASC' in p for p in pages))
    def test_no_activity_does_not_stop_contact(self):
        api=FakeAPI();cycle(api,self.store,lambda rows:[])
        self.assertTrue(all(api.active.values()));self.assertFalse(any(x[1]!='GET' for x in api.calls))
    def test_partial_failure_is_durable_and_retried_after_restart(self):
        api=FakeAPI();api.fail='/campaigns/2/contact/'
        self.store.enqueue(42,'applicant-1','2026-09-07T12:01:00Z')
        cycle(api,self.store,lambda rows:[])
        self.assertEqual(self.store.db.execute('SELECT delivered_at FROM stops').fetchone()[0],None)
        self.store.db.execute('UPDATE stops SET next_attempt=0');self.store.db.commit()
        self.store.db.close();self.store=Store(self.temp.name+'/state.db')
        api.fail=None;cycle(api,self.store,lambda rows:[])
        self.assertFalse(any(api.active.values()));self.assertEqual(self.store.due(),[])
    def test_saved_stop_delivered_even_when_apply_is_down(self):
        api=FakeAPI();self.store.enqueue(42,'applicant-1','2026-09-07T12:01:00Z')
        cycle(api,self.store,lambda _: (_ for _ in ()).throw(RuntimeError('apply_down')))
        self.assertFalse(any(api.active.values()))
    def test_existing_stop_prevents_manual_reentry(self):
        api=FakeAPI('2026-09-07 12:01:00');self.store.enqueue(42,None,api.stop);self.store.delivered(42)
        cycle(api,self.store,lambda _:self.fail('should not query stopped applicant'))
        self.assertFalse(any(api.active.values()))
    def test_duplicate_event_is_idempotent(self):
        self.store.enqueue(42,'a','2026-09-07T12:01:00Z');self.store.enqueue(42,'a','2026-09-07T12:02:00Z')
        self.assertEqual(len(self.store.due()),1);self.assertEqual(self.store.due()[0][2],'2026-09-07T12:01:00Z')
    def test_no_email_send_or_publication_route(self):
        api=FakeAPI();deliver(api,42,'a','2026-09-07T12:01:00Z')
        self.assertFalse(any('/send' in p or d and d.get('isPublished') for p,m,d in api.calls))
    def test_timezone_conversion(self):
        self.assertEqual(instant('2026-09-07T16:00:00+04:00'),instant('2026-09-07 12:00:00'))
        self.assertEqual(instant('2026-09-07T08:00:00-04:00'),instant('2026-09-07 12:00:00'))

if __name__=='__main__':unittest.main()
