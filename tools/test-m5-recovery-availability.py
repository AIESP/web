"""Current real inventory reconciliation; synthetic publication only for counters."""
import pathlib,json,tempfile,subprocess,sys,copy,unittest
R=pathlib.Path(__file__).resolve().parents[1]
class RecoveryAvailability(unittest.TestCase):
 def setUp(self):
  self.t=tempfile.TemporaryDirectory();self.d=pathlib.Path(self.t.name);self.manifest=json.loads((R/'docs/platform/research/m5-published041-manifest-recovery-20261127.json').read_text());self.overlay=json.loads((R/'docs/platform/research/m5-accessory-recovery-availability-20261127.json').read_text())
 def tearDown(self):self.t.cleanup()
 def run_ledger(self,manifest=None,overlay=None):
  m=manifest or self.manifest;o=overlay or self.overlay;mp=self.d/'manifest.json';op=self.d/'availability.json';out=self.d/'ledger.json';mp.write_text(json.dumps(m));op.write_text(json.dumps(o));result=subprocess.run([sys.executable,str(R/'tools/build-m5-accessory-delivery-ledger.py'),'--manifest',str(mp),'--published-through',m['batches'][-1]['number'],'--recovery-availability',str(op),'--output',str(out)],capture_output=True,text=True);return result,json.loads(out.read_text())if result.returncode==0 else None
 def test_actual041_counts_do_not_promote_lost_ready_work(self):
  r,d=self.run_ledger();self.assertEqual(r.returncode,0,r.stderr);s=d['summary'];self.assertEqual((s['targetSkus'],s['publishedNewCatalogSkus']),(293,205));self.assertGreaterEqual(s['currentReferencedTargetModels'],209);self.assertEqual((s['geometrySourceBlockers'],s['historicalGeometrySourceBlockers']),(0,11));self.assertEqual(s['unavailableHistoricalWorkPackets'],sum(row['availability'].startswith('historical-')for row in self.overlay['rows']));self.assertEqual(s['publishedReviewedLegacyTargets'],0)
 def test_five_existing_reviews_count_primary_not_new(self):
  m=copy.deepcopy(self.manifest);cat=json.loads((R/'web/platform/catalog/accessories.json').read_text())['items'];skus=['U003','U004','U005','U006','U027'];items=[{'id':e['id'],'sku':e['sku'],'name':e['name']}for e in cat if e['sku']in skus];self.assertEqual(len(items),5);m['batches'].append({'number':'042','sourceProposal':'legacy-a-fixture','items':[],'processedItems':items,'newCount':0,'processedCount':5,'sha256':'synthetic counter fixture; no actualpublicationclaim'});r,d=self.run_ledger(m);self.assertEqual(r.returncode,0,r.stderr);s=d['summary'];self.assertEqual(s['publishedNewCatalogSkus'],205);self.assertEqual((s['publishedPrimaryTargets'],s['publishedReviewedLegacyTargets'],s['legacyTargetReferencesPendingReview']),(210,5,2));self.assertTrue(all(row['state']=='published-legacy-model-review'for row in d['rows']if row['sku']in skus))
 def test_duplicate_unknown_or_sha_only_ready_refused(self):
  for kind in['duplicate','unknown','old-sha-ready']:
   o=copy.deepcopy(self.overlay)
   if kind=='duplicate':o['rows'].append(copy.deepcopy(o['rows'][0]))
   elif kind=='unknown':o['rows'][0]['sku']='not-a-target'
   else:o['rows'][0]['availability']='source-ready-awaiting-integration';o['rows'][0]['actualNewBytesVerified']=False
   with self.subTest(kind=kind):self.assertNotEqual(self.run_ledger(overlay=o)[0].returncode,0)
 def test_previously_processed_primary_cannot_fill_new_review_batch(self):
  m=copy.deepcopy(self.manifest);item=copy.deepcopy(m['batches'][0]['items'][0]);m['batches'].append({'number':'042','items':[],'processedItems':[item],'newCount':0,'processedCount':1,'sha256':'synthetic repeatedprimaryfixture'});r,_=self.run_ledger(m);self.assertNotEqual(r.returncode,0);self.assertIn('primary target cannot count twice',r.stderr)
 def test_current_primary_excludes_historical_scope_changes_and_counts_reviews(self):
  r,d=self.run_ledger();self.assertEqual(r.returncode,0,r.stderr);s=d['summary'];self.assertEqual((s['publishedPrimaryTargets'],s['publishedCurrentTargetPrimaryCount'],s['remainingCurrentPrimary'],s['publishedCurrentScopeExcludedPrimaryCount']),(205,202,91,3));self.assertEqual(s['publishedCurrentTargetPrimaryCount']+s['remainingCurrentPrimary'],293)
  skus=['U003','U004','U005','U006','U027'];cat=json.loads((R/'web/platform/catalog/accessories.json').read_text())['items'];items=[{'id':e['id'],'sku':e['sku'],'name':e['name']}for e in cat if e['sku']in skus];m=copy.deepcopy(self.manifest);m['batches'].append({'number':'042','items':[],'processedItems':items,'newCount':0,'processedCount':5,'sha256':'synthetic review counter fixture'});r,d=self.run_ledger(m);self.assertEqual(r.returncode,0,r.stderr);s=d['summary'];self.assertEqual((s['publishedPrimaryTargets'],s['publishedCurrentTargetPrimaryCount'],s['remainingCurrentPrimary'],s['publishedCurrentScopeExcludedPrimaryCount']),(210,207,86,3))
 def test_reassessed_psu_preserves_owner_historical_blocker_and_no_publication_credit(self):
  r,d=self.run_ledger();self.assertEqual(r.returncode,0,r.stderr);rows=[row for row in d['rows']if row['sku']in ['A024-B','A024-C','A024-D']];self.assertEqual(len(rows),3);self.assertTrue(all(row['state']=='prepared-source-reference-pending-publication'and row['historicalSourceWorkState']=='blocked-geometry-source'and row['sourceOwner']=='inventory_expansions'and row['excludedAsConsumable']is False and row['currentReferencedModel']and row['recoveryAvailability']['actualNewBytesVerified']and 'publication'not in row for row in rows));self.assertEqual((d['summary']['geometrySourceBlockers'],d['summary']['historicalGeometrySourceBlockers'],d['summary']['publishedNewCatalogSkus']),(0,11,205));moved=[row for row in d['rows']if row['sku']in ['A098','A090-V12','A134-V2','A133-B','A114']];self.assertEqual(len(moved),5);self.assertTrue(all(row['sourceOwner']=='models_batch1'for row in moved))
  for sku in ['A024-B','A024-C','A024-D']:
   o=copy.deepcopy(self.overlay);row=next(row for row in o['rows']if row['sku']==sku);row['freshEvidence']['sha256']='0'*64
   with self.subTest(sku=sku):
    r,_=self.run_ledger(overlay=o);self.assertNotEqual(r.returncode,0);self.assertIn('Fresh workpacket evidence changed',r.stderr)
if __name__=='__main__':unittest.main()
