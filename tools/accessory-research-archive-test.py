#!/usr/bin/env python3
"""Exercise original-acquisition/derived-source binding and unsafe cache rejection."""
import copy,hashlib,json,runpy,tempfile,unittest
from pathlib import Path
resolve=runpy.run_path(str(Path(__file__).with_name('validate-accessory-batch-knowledge.py')))['research_archive']
class SourceBinding(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.d=Path(self.tmp.name);self.source=dict(id='vendor-family',url='https://example.org/source.pdf',resolvedUrl='https://example.org/source.pdf',fetchedAt='2026-11-26T00:00:00Z',mediaType='application/pdf',bytes=3,sha256=hashlib.sha256(b'raw').hexdigest(),archiveName='reference-source.pdf');self.write(self.source);self.plan=dict(sku='U000',researchOnlySourceArchives=[dict(sourceId='vendor-family',cacheFile='source.pdf',derivedEvidence=dict(file='facts.json',sha256=self.digest))])
 def write(self,origin):
  p=self.d/'facts.json';p.write_text(json.dumps(dict(originalAcquisition=origin,derivation=dict(notOriginalHttpBytes=True))));self.digest=hashlib.sha256(p.read_bytes()).hexdigest()
 def test_exact_binding_and_explicit_cache(self):
  self.assertEqual(resolve(self.source,self.plan,self.d,self.d),self.d/'U000/source.pdf')
  with self.assertRaises(AssertionError):resolve(self.source,self.plan,self.d,None)
 def test_mutated_derived_hash_and_original_identity(self):
  p=copy.deepcopy(self.plan);p['researchOnlySourceArchives'][0]['derivedEvidence']['sha256']='0'*64
  with self.assertRaises(AssertionError):resolve(self.source,p,self.d,self.d)
  for key in self.source:
   altered=copy.deepcopy(self.source);altered[key]=999 if key=='bytes'else'changed';self.write(altered);p=copy.deepcopy(self.plan);p['researchOnlySourceArchives'][0]['derivedEvidence']['sha256']=self.digest
   with self.assertRaises(AssertionError,msg=key):resolve(self.source,p,self.d,self.d)
 def test_unsafe_or_undeclared_inputs(self):
  for field in['cacheFile','derivedEvidence']:
   p=copy.deepcopy(self.plan);entry=p['researchOnlySourceArchives'][0]
   if field=='cacheFile':entry[field]='../secret.pdf'
   else:entry[field]['file']='../secret.json'
   with self.assertRaises(AssertionError):resolve(self.source,p,self.d,self.d)
  p=copy.deepcopy(self.plan);p['researchOnlySourceArchives']=[]
  with self.assertRaises(AssertionError):resolve(self.source,p,self.d,self.d)
 def test_canonical_seconds_require_exact_original_fraction(self):
  original=copy.deepcopy(self.source);original['fetchedAt']='2026-11-26T00:00:00.123456Z';self.write(original);plan=copy.deepcopy(self.plan);plan['researchOnlySourceArchives'][0]['derivedEvidence']['sha256']=self.digest
  source=copy.deepcopy(original);source['fetchedAt']='2026-11-26T00:00:00Z';source['acquisitionTimestampOriginal']=original['fetchedAt']
  self.assertEqual(resolve(source,plan,self.d,self.d),self.d/'U000/source.pdf')
  for change in ['wrong-second','wrong-original','missing-original']:
   with self.subTest(change=change):
    altered=copy.deepcopy(source)
    if change=='wrong-second':altered['fetchedAt']='2026-11-26T00:00:01Z'
    elif change=='wrong-original':altered['acquisitionTimestampOriginal']='2026-11-26T00:00:00.123457Z'
    else:del altered['acquisitionTimestampOriginal']
    with self.assertRaises(AssertionError):resolve(altered,plan,self.d,self.d)
if __name__=='__main__':unittest.main()
