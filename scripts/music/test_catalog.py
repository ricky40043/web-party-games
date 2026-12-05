import hashlib,json,pathlib,unittest
import numpy as np
from analyze_music import decode
ROOT=pathlib.Path(__file__).resolve().parents[2]
MUSIC=ROOT/'frontend/public/media/music'
class CatalogTests(unittest.TestCase):
 def setUp(self):self.c=json.loads((MUSIC/'catalog.json').read_text())
 def test_assets(self):
  self.assertEqual(len(self.c['tracks']),20)
  for t in self.c['tracks']:
   p=MUSIC/t['file']; self.assertEqual(hashlib.sha256(p.read_bytes()).hexdigest(),t['sha256']);self.assertAlmostEqual(len(decode(p))/22050,40,places=3)
 def test_beats(self):
  for t in self.c['tracks']:
   b=np.array(t['beats']);self.assertEqual(b[0],t['offset']);self.assertGreaterEqual(b[0],0);self.assertLess(b[-1],t['duration']);self.assertTrue(np.all(np.diff(b)>0));self.assertLess(abs(60/np.median(np.diff(b))-t['bpm']),4)
 def test_pools(self):
  self.assertEqual(len(self.c['gamePools']),10); valid={x['id'] for x in self.c['tracks']}
  for p in self.c['gamePools'].values():self.assertGreaterEqual(len(set(p)),5);self.assertTrue(set(p)<=valid)
if __name__=='__main__':unittest.main()
