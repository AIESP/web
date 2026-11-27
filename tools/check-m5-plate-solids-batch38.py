#!/usr/bin/env python3
"""Numerically test exported closed plates; compare the retained negative revision."""
import copy,hashlib,json,subprocess,pathlib,sys
from m5_qa_fixtures import historical_blob
import numpy as np
import trimesh
from shapely.geometry import Polygon
R=pathlib.Path(__file__).resolve().parents[1]
BASE='910ac80621a9e166c30ff59c5fbef7edd265024d'
IDS=['m5stack-unit-glass-u158','m5stack-unit-rollercan-lite-u188']
sha=lambda b:hashlib.sha256(b).hexdigest()
def blob(ref,path):return historical_blob(ref,path)
def write(path,value):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
def partbytes(meta,b,p):return b[p['byteOffset']:p['byteOffset']+p['vertexCount']*24]
def authorized_bearing_plan(plan,path):
 # Only the reviewed stepped-seat contract can replace the old cap probes.
 approved=json.loads(blob('a9fc859ed188708ca33a33924fd5f6558462b539',path+'model-plan.json'))
 keys=['bearingReconstruction','nativeParts','proxies','derived','boards','grove','anchors','textures','displayBounds','sourceTargets']
 assert all(plan.get(k)==approved.get(k)for k in keys),'Unknown bearing reconstruction contract'
 parts={p['id']:p['shape']for p in plan['proxies']}
 assert all(parts.get(k)==v for k,v in{'motor-front-cap':'plate','motor-front-bearing-seat-floor':'plate','motor-bearing-rim':'tube'}.items())
def metrics(meta,b,plan):
 out=[]
 for q in plan.get('proxies',[]):
  if q['shape']!='plate':continue
  p=next(p for p in meta['parts'] if p['name']==q['id']);v=np.frombuffer(partbytes(meta,b,p),dtype='<f4').reshape(-1,6)
  mesh=trimesh.Trimesh(vertices=v[:,:3],faces=np.arange(len(v)).reshape(-1,3),process=False)
  # Welding is for analysis only. Published triangles and normals are not rewritten.
  mesh.merge_vertices(digits_vertex=6)
  expected=Polygon(q['outline'],q.get('holes',[])).area*q['depth']
  x=max(a[0]for a in q['outline']);lo=q['centerZ']-q['depth']/2;hi=q['centerZ']+q['depth']/2
  selected=(np.max(np.abs(mesh.triangles[:,:,0]-x),axis=1)<1e-4)&(np.ptp(mesh.triangles[:,:,2],axis=1)>.5*(hi-lo))
  samples=mesh.face_normals[selected].tolist()
  volume=float(mesh.volume)
  out.append({'part':q['id'],'vertexCount':p['vertexCount'],'sha256':sha(partbytes(meta,b,p)),'analysisWeldDigits':6,'watertight':bool(mesh.is_watertight),'windingConsistent':bool(mesh.is_winding_consistent),'signedVolumeMm3':volume,'independentPolygonAreaTimesDepthMm3':expected,'volumeErrorMm3':abs(volume-expected),'volumeToleranceMm3':max(.001,expected*1e-5),'knownOuterPositiveXNormals':samples,'pass':bool(mesh.is_watertight and mesh.is_winding_consistent and volume>0 and abs(volume-expected)<=max(.001,expected*1e-5) and all(n[0]>.98 for n in samples))})
 return out
rows=[]
for id in IDS:
 path='web/platform/assets/'+id+'/';base=R/path;plan=json.loads((base/'model-plan.json').read_text());newbytes=(base/'model.json').read_bytes();new=json.loads(newbytes);oldbytes=blob(BASE,path+'model.json');old=json.loads(oldbytes);nb=(base/'geometry.bin').read_bytes();ob=blob(BASE,path+'geometry.bin')
 if blob(BASE,path+'model-plan.json')!=(base/'model-plan.json').read_bytes():
  assert id=='m5stack-unit-rollercan-lite-u188','Unknown changed plate recipe'
  authorized_bearing_plan(plan,path)
  for bad in [dict(plan,bearingReconstruction=True),dict(plan,proxies=[p for p in plan['proxies']if p['id']!='motor-front-bearing-seat-floor'])]:
   try:authorized_bearing_plan(bad,path)
   except AssertionError:pass
   else:raise AssertionError('Unknown bearing contract was accepted')
  moved=copy.deepcopy(plan);moved['bearingReconstruction']['seat']['supportTopMm']+=.1
  try:authorized_bearing_plan(moved,path)
  except AssertionError:pass
  else:raise AssertionError('Changed bearing seat was accepted')
  subprocess.run([sys.executable,str(R/'tools/check-m5-u188-bearing.py')],cwd=R,check=True)
  current=json.loads((R/'docs/platform/evidence'/id/'bearing-correction/solid-identity-check.json').read_text())
  rows.append({'id':id,'modelSha256':current['modelSha256'],'plates':len(current['corrected']),'currentPassed':len(current['corrected']),'contract':'a9fc859e stepped seat/cap/ring; original910/1b87 negative evidence retained','unknownContractVariantsRejected':3})
  continue
 oldparts={p['name']:p for p in old['parts']};names={q['id']for q in plan.get('proxies',[])if q['shape']=='plate'};unchanged=[]
 for p in new['parts']:
  if p['name']not in names:
   before=partbytes(old,ob,oldparts[p['name']]);after=partbytes(new,nb,p);assert before==after,p['name']+' unexpectedly changed';unchanged.append({'part':p['name'],'basis':p['basis'],'sha256':sha(after)})
 before=metrics(old,ob,plan);after=metrics(new,nb,plan);assert all(x['pass']for x in after);assert any(not x['pass']for x in before),'Negative baseline unexpectedly passes'
 for file,h in old['artifacts'].items():
  if file!='geometry.bin':assert new['artifacts'][file]==h,'Source/texture change '+file
 result={'schemaVersion':'1','id':id,'baselineCommit':BASE,'baselineModelSha256':sha(oldbytes),'modelSha256':sha(newbytes),'geometrySha256':sha(nb),'method':'Actual exported float32 triangle bytes. Analysis-only vertex weld to 6 decimal mm; watertight topology, winding, positive signed volume and independent source polygon-area times depth. Known exterior +X normals are also sampled. Actual FrontSide rays are a separate check.','negativeBaseline':before,'corrected':after,'unchangedNonPlateParts':unchanged,'nativeAndOtherGeometry':'byte-identical','sourcePlanAndTextures':'byte-identical','scope':'This verifies generated closed plate orientation, not unknown hardware fit, GPU shading, circuit execution or native CAD face orientation.'};write(R/'docs/platform/evidence'/id/'plate-solids-check.json',result);rows.append({'id':id,'modelSha256':sha(newbytes),'plates':len(after),'negativeBaselineFailed':sum(not x['pass']for x in before),'currentPassed':len(after)})
# Earlier lanes do not contain this private geometry path; record every inspected
# plan and builder digest rather than trusting old visual impressions.
impact=[]
for n,ref in [(13,'3bec73344f4957ae842835d4b5d1fe5d677af344'),(18,'1333f5ab33676284861d6da5f05dd9f038cb8bf3'),(23,'2a6a51d3f149db934aadfa4c1dfa5c442dd9aebe'),(28,'3239e2aecbed5554242135c8c30418230cf1634f'),(33,'cb3d5eca94c0ca5ab0f1da0107b99338d11354c7')]:
 script=blob(ref,f'tools/rebuild-m5-accessory-batch{n}.py');items=json.loads(blob(ref,f'docs/platform/research/m5-accessory-batch{n}-candidates.json'))['items'];plans=[]
 for item in items:
  pb=blob(ref,'web/platform/assets/'+item['id']+'/model-plan.json');p=json.loads(pb);private=[q['id']for q in p.get('proxies',[])if q.get('shape')=='plate'];assert not private;plans.append({'id':item['id'],'planSha256':sha(pb),'privateClosedPlateCount':len(private)})
 assert b"shape=='plate'"not in script and b'fix_normals'not in script
 impact.append({'packet':n,'commit':ref,'builderSha256':sha(script),'privatePlateBranch':False,'fixNormalsCall':False,'plans':plans})
write(R/'docs/platform/evidence/m5-accessory-batch38/plate-normal-correction-current.json',{'schemaVersion':'1','baselineCommit':BASE,'status':'current-glass-plates-and-authorized-u188-bearing-solids','rootCause':'Private batch38/43 offline plate extrusion used input ring winding for side walls, then fix_normals on unwelded faces. A clockwise exterior produced inward side faces. Corrected exterior CCW and holes CW; native CAD and shared renderer unchanged. The later authorized U188 stepped seat uses its independent current solid/identity checks rather than obsolete cap dimensions.','currentModels':rows,'earlierPrivateHelperImpactScan':impact,'limitations':'Original four-solid normal correction remains historical in plate-normal-correction.json. Zero occurrences in the 25 earlier plans scopes out this private branch; it is not a claim that all unrelated geometry is certified. Shared derived plate geometry is built by the existing Three extrusion path.'})
print(json.dumps(rows,indent=2))
