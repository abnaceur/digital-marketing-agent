import tempfile, unittest
from unittest.mock import patch
import worker

class API:
  def __init__(self): self.calls=[];self.contact=None
  def call(self,path,method='GET',data=None):
    self.calls.append((path,method,data))
    if path.startswith('/api/contacts?'): return {'contacts':{} if self.contact is None else {'7':self.contact}}
    if path=='/api/contacts/new': self.contact={'id':7,'fields':{'all':{'email':data['email']}}};return {'contact':self.contact}
    if path=='/api/contacts/7/edit': return {'contact':{}}
    if path.endswith('/add') or path.endswith('/remove'): return {'success':1}
    raise AssertionError(path)

class Tests(unittest.TestCase):
  def setUp(self):
    self.tmp=tempfile.TemporaryDirectory();self.store=worker.Store(self.tmp.name+'/state.db');self.api=API()
    self.row={'applicantId':'a1','email':'x@example.invalid','firstName':'X','targetGame':'gameone','targetStartedAt':'2026-09-20T00:00:00Z','passed':False}
  def tearDown(self): self.store.db.close();self.tmp.cleanup()
  def test_enroll_once_and_stop_when_candidate_disappears(self):
    with patch.object(worker,'CAMPAIGN_ID',9):
      worker.cycle(self.api,self.store,[self.row]);worker.cycle(self.api,self.store,[self.row])
      self.assertEqual(sum(p.endswith('/add') for p,_,_ in self.api.calls),1)
      worker.cycle(self.api,self.store,[])
      self.assertEqual(sum(p.endswith('/remove') for p,_,_ in self.api.calls),1)
      self.assertIsNotNone(self.store.db.execute('SELECT stopped_at FROM enrollments').fetchone()[0])
  def test_email_hash_prevents_duplicate_applicant(self):
    self.store.see(self.row);second={**self.row,'applicantId':'a2'};self.store.see(second)
    self.assertEqual(self.store.db.execute('SELECT COUNT(*) FROM enrollments').fetchone()[0],1)

if __name__=='__main__': unittest.main()
