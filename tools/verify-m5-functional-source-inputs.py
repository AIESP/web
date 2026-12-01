#!/usr/bin/env python3
"""No-network retained source hash and independent binary STL source audit."""
import argparse,collections,datetime,gzip,hashlib,json,math,pathlib,platform,struct
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
def read(p):return json.loads(p.read_bytes())
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
p=argparse.ArgumentParser();p.add_argument('--sources',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();r=a.sources.resolve();resource=r/'docs/platform/research/m5-functional-resource-source-preparation';chain=r/'docs/platform/research/m5-chain235236-source-preparation';checks=[]
privateOriginals=[]
for directory,key in [(resource,'files'),(chain,'sources')]:
 manifest=read(directory/'retained-source-inputs.json')
 for item in manifest.get('privateOriginals',[]):
  if directory==resource:f=resource/item['file']
  else:f=r/'web/platform/assets'/('m5stack-chain-'+('imu-u235'if item['sku']=='U235'else'dlight-u236'))/item['archiveName']
  assert not f.exists(),('Private original must not occur in public retained tree',f)
  assert item['publicRetention']=='omitted-private-original' and len(item['sha256'])==64 and item['originalAcquisitionUtc']
  privateOriginals.append({'file':str(f.relative_to(r)),'originalSha256':item['sha256'],'originalAcquisitionUtc':item['originalAcquisitionUtc'],'publicFileAbsent':True,'reason':item['reason']})
for item in read(resource/'retained-source-inputs.json')['files']:
 b=(resource/item['file']).read_bytes();assert sha(b)==item['sha256'] and len(b)==item['bytes'];checks.append({'scope':'resources-three','sourceId':item['sourceId'],'file':str((resource/item['file']).relative_to(r)),'bytes':len(b),'sha256':sha(b),'retentionType':item['type'],'originalBodySha256':item.get('originalBodySha256')})
for item in read(chain/'retained-source-inputs.json')['sources']:
 skus=[item['sku']]if item.get('sku')else['U235','U236']
 for sku in skus:
  folder='m5stack-chain-'+('imu-u235'if sku=='U235'else'dlight-u236');f=r/'web/platform/assets'/folder/item['archiveName'];b=f.read_bytes();assert sha(b)==item['sha256']and len(b)==item['bytes'];assert not item.get('gitBlob')or blob(b)==item['gitBlob'];checks.append({'scope':'chain-two','sourceId':item['id'],'sku':sku,'file':str(f.relative_to(r)),'bytes':len(b),'sha256':sha(b),'gitBlobSha1':blob(b),'originalHttpFetchedAt':item['fetchedAt']})
fw=read(chain/'firmware-protocol-investigation.json');archives=[]
for item in fw['sources']:
 if item.get('retainedArchive'):
  z=item['retainedArchive'];b=(chain/z['file']).read_bytes();raw=gzip.decompress(b);assert sha(b)==z['sha256']and len(b)==z['bytes'];assert sha(raw)==z['decompressedSha256']==item['sha256']and len(raw)==item['bytes'];archives.append({'file':z['file'],'gzipSha256':sha(b),'originalBodySha256':sha(raw),'originalHttpFetchedAt':item['fetchedAt']})
 elif item['file'].lower().endswith('.pdf'):
  sku=item['sku']if item.get('sku')else('U235'if 'IMU'in item['file']else'U236');folder='m5stack-chain-'+('imu-u235'if sku=='U235'else'dlight-u236');f=r/'web/platform/assets'/folder/pathlib.Path(item['file']).name;b=f.read_bytes();assert sha(b)==item['sha256'] and len(b)==item['bytes'];checks.append({'scope':'chain-protocol-pdf','sourceId':item['id'],'sku':sku,'file':str(f.relative_to(r)),'bytes':len(b),'sha256':sha(b),'originalHttpFetchedAt':item['fetchedAt']})
for item in fw['linkedImages']:
 assert item['status']=='linked-not-downloaded' and item['imageSha256']is None and item['factoryRoleConfirmed']is False and item['simulationVerified']is False
tree=json.loads(gzip.decompress((resource/'manufacturer-tree.json.gz').read_bytes()));assert tree.get('truncated')is False;paths=[x['path']for x in tree['tree']];footprints=[x for x in paths if x.lower().endswith('.kicad_mod')];treeReview={'revision':tree['sha'],'entries':len(paths),'truncated':tree['truncated'],'footprintsTotal':len(footprints),'footprintPaths':footprints,'embeddedStepScope':'The complete fixed tree contains twelve Stamp-family footprints, none of these five target SKUs. No exact target embedded STEP candidate is present; unrelated Stamp footprints are not borrowed as target board CAD.','exactSkuPaths':{sku:[x for x in paths if sku in x.split('/')]for sku in['U020','A016','A155','U235','U236']},'exactDirectoryCandidates':{sku:[x for x in paths if any(seg.startswith(sku+'_')for seg in x.split('/'))]for sku in['U020','A016','A155','U235','U236']},'relatedNameCandidatesNotExactCad':[x for x in paths if 'charger'in x.lower()or 'bridge'in x.lower()]}
def vecsub(a,b):return tuple(x-y for x,y in zip(a,b))
def cross(a,b):return(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def stl(path):
 b=path.read_bytes();n=struct.unpack_from('<I',b,80)[0];assert len(b)==84+50*n;tri=[]
 for i in range(n):
  values=struct.unpack_from('<12fH',b,84+i*50);t=[tuple(values[j:j+3])for j in[3,6,9]];assert all(math.isfinite(x)for p in t for x in p);assert sum(x*x for x in cross(vecsub(t[1],t[0]),vecsub(t[2],t[0])))>0;tri.append(t)
 parent=list(range(n))
 def find(x):
  while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
  return x
 first=collections.defaultdict(list)
 for i,t in enumerate(tri):
  for j in range(3):first[tuple(sorted([t[j],t[(j+1)%3]]))].append(i)
 # Connected faces share a manifold edge, not merely one point. Native
 # assembled shells can meet at isolated vertices or coincident multi-edges.
 for ids in first.values():
  if len(ids)==2:parent[find(ids[0])]=find(ids[1])
 components=collections.defaultdict(list)
 for i in range(n):components[find(i)].append(i)
 ordered=sorted(components.values(),key=min);records=[]
 for idx,ids in enumerate(ordered):
  points=[v for i in ids for v in tri[i]];edges=collections.Counter();oriented=collections.Counter();volume=0
  for i in ids:
   t=tri[i];volume+=dot(t[0],cross(t[1],t[2]))/6
   for j in range(3):v,w=t[j],t[(j+1)%3];edges[tuple(sorted([v,w]))]+=1;oriented[(v,w)]+=1
  bounds=[[min(v[j]for v in points)for j in range(3)],[max(v[j]for v in points)for j in range(3)]];closed=all(v==2 for v in edges.values());winding=all(oriented[(v,w)]==oriented[(w,v)]for v,w in oriented);assert closed and winding and volume>0,(path.name,idx,len(ids),bounds,closed,winding,volume)
  records.append({'componentInRawFirstFaceOrder':idx,'rawFaceIds':ids,'faces':len(ids),'boundsMm':bounds,'extentsMm':[hi-lo for lo,hi in zip(*bounds)],'watertightByExactFloatEdgeIncidence':closed,'windingByOpposedDirectedEdges':winding,'signedVolumeMm3':volume})
 return b,tri,records
cad=[]
specs=[('U020',resource/'retained/U020-source.stl',[1532,1532,1684,1684],[[ -1,0,0,-529.268798828125],[0,1,0,-225.22348022460938],[0,0,-1,4]],[24,32,8]),('U235',r/'web/platform/assets/m5stack-chain-imu-u235/Chain_IMU.stl',[3044,3044,800,800],read(r/'web/platform/assets/m5stack-chain-imu-u235/model-plan.json')['sourceTransform']['matrixRows'][:3],[24,24,16]),('U236',r/'web/platform/assets/m5stack-chain-dlight-u236/Chain_DLight.stl',[3044,3044,800,800],read(r/'web/platform/assets/m5stack-chain-dlight-u236/model-plan.json')['sourceTransform']['matrixRows'][:3],[24,24,16])]
for sku,path,counts,M,target in specs:
 b,tri,components=stl(path);assert sorted(x['faces']for x in components)==sorted(counts);installed=[0,3]if sku=='U020'else[0,2];expectedFaces=[1532,1684]if sku=='U020'else[3044,800]
 # The root checkpoint component ordering is a Trimesh discovery convention.
 # Match by actual source bounds if raw first-face ordering differs.
 if sku=='U020':selected=[c for c in components if abs(c['boundsMm'][0][0]+541.268798828125)<.001]
 else:selected=[c for c in components if c['boundsMm'][0][0]<260 and c['boundsMm'][1][0]<270]
 assert sorted(c['faces']for c in selected)==sorted(expectedFaces),(sku,'rawcomponent selection',[(c['faces'],c['boundsMm'])for c in components]);vertices=[]
 for c in selected:
  for i in c['rawFaceIds']:
   for v in tri[i]:vertices.append([sum(row[j]*v[j]for j in range(3))+row[3]for row in M])
 bounds=[[min(v[j]for v in vertices)for j in range(3)],[max(v[j]for v in vertices)for j in range(3)]];size=[hi-lo for lo,hi in zip(*bounds)];assert max(abs(x-y)for x,y in zip(size,target))<.01
 for c in components:c['rawFaceIdsSha256']=sha((json.dumps(c.pop('rawFaceIds'),indent=2)+'\n').encode())
 cad.append({'sku':sku,'file':str(path.relative_to(r)),'sourceSha256':sha(b),'gitBlobSha1':blob(b),'totalSourceFaces':len(tri),'components':components,'installedFaceCount':sum(c['faces']for c in selected),'rigidTransformRows':M,'scale':1,'measuredInstalledMm':size,'nominalSourceBodyTargetMm':target,'scope':'Independent pure-Python binary-STL parsing, exact vertex connectivity, closed edge incidence, opposite edge winding and positive signed volume, then rigid source coordinate measurement. This is source-CAD evidence only; no final model, firmware or visual acceptance.'})
report={'schemaVersion':'1','localVerificationAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'httpRequests':0,'omittedPrivateOriginals':privateOriginals,'retainedFileChecks':checks,'retainedFileCheckCount':len(checks),'firmwareTreeArchives':archives,'manufacturerTreeReview':treeReview,'nativeCad':cad,'availableForModeling':['All three source STL binaries,22 retained Chain photos and source-selected resource photos/drawings/PDFs/licenses; see current exact retained manifest. Five whole packaging views are private originals with preserved acquisition identities.','Chain UART/firmware investigation and two protocol PDFs','Original source-derived tables and parent source-only plans/proofs'],'intentionalNotMirrored':['Six resource raw HTML/store JSON bodies: exact original HTTP hashes/times remain, minimal technical tables and source photographs retained','Chain original full HTML and firmware driver/internal source text: receipts/excerpts and fixed Git blob identities retained; not a fresh re-fetch','Three resource PDFs are metadata-minimized derivatives with distinct original SHA; never label derivative as original download','Four firmware .bin/.hex URLs are linked only; image hashes null and no factory/guest acceptance'],'unprotectedGaps':['U020 former824/1c6 finalmodel/binary/CPU and finalproducer were not protected; reconstruct using source and prior parameters with new validation','Legacy-b former610/96d review deltas were not protected; preserve restored published behavior/native baseline and rerun own reviews','A016/A155/U235/U236 have source packets only; no final model/KB/candidate or adaptation completion'],'modelCredit':0,'newCatalogCredit':0,'electricalAndPhysicalAcceptance':False};report.update(uniqueRetainedFiles=len({x['file']for x in checks}),producerSha256=sha(pathlib.Path(__file__).read_bytes()),pythonVersion=platform.python_version(),duplicateSharedLicenseReferences='Original Chain manifest repeats the identical shared license record. Count includes references; unique file count is separate. Deduplicate final per-product source IDs without overwriting acquisition history.',sourceConnectivityMethodCorrection='Initial vertex-touch predicate was rejected because assembled shell bodies can meet at isolated vertices. Current independent parser groups faces through manifold shared edges and verifies each closed/opposed/positive-volume body; native bytes unchanged.');write(a.output,report);print('Verified',len(checks),'retained file references,',len(archives),'firmware archive bodies,',len(cad),'native CAD sources; zero new models/HTTP')
