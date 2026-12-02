from pathlib import Path
import subprocess,json,hashlib,argparse,tarfile
ap=argparse.ArgumentParser();ap.add_argument('--core-repo',type=Path,required=True);ap.add_argument('--material-tree',type=Path,required=True);ap.add_argument('--raw-tar',type=Path,required=True);a=ap.parse_args();W=Path(__file__).resolve().parents[2];O=W/'target/derived-photo-occlusion';O.mkdir(parents=True,exist_ok=True);BASE='7292ecd1bb69dfa9d6878fe43f43c351a7fa19ad';D='9912e119236360d0edccf59979dd684d01bfadcb';E='docs/platform/evidence/ports-m5stack-20261201';rows=[]
def h(b):return hashlib.sha256(b).hexdigest()
def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.PIPE)
def fixed(c,p):return git(a.core_repo,'show',c+':'+p)
def put(p,b,origin):
 q=W/p;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b);rows.append({'path':p,'bytes':len(b),'sha256':h(b),'origin':origin})
registry={};owners={}
for m in json.loads(fixed(BASE,'config/material-workspace.json'))['modules']:
 if not m.get('gitlinkPath'):continue
 pin=git(a.core_repo,'ls-tree',BASE,m['gitlinkPath']).decode().split()[2];kind=m['path'].split('/')[-1];repo=a.material_tree/m['gitlinkPath'];mb=git(repo,'show',pin+':'+kind+'/manifest.json');assert h(mb)==m['manifestSha256'];owners[m['id']]={'repo':repo,'pin':pin,'kind':kind,'brand':m['gitlinkPath'].split('/')[-1]}
 for r in json.loads(mb)['files']:registry[r['path']]=r

def material(p):
 r=registry[p];o=owners[r['storage']['module']];name=o['kind']+'/'+r['storage']['path'];b=git(o['repo'],'show',o['pin']+':'+name);assert len(b)==r['bytes']and h(b)==r['sha256'];return b,{'brand':o['brand'],'commit':o['pin'],'path':name}
def textures(m):
 out=[]
 for p in m.get('parts',[])+m.get('derivedParts',[]):
  t=p.get('texture');name=t if isinstance(t,str)else t.get('file')if isinstance(t,dict)else None
  if name:out.append(name)
 return sorted(set(out))
catalogs={k:json.loads(fixed(BASE,'web/platform/catalog/'+k+'.json'))for k in ['products','accessories']};cases=[]
ids=['m5stack-chain-imu-u235','lilygo-t-display-s3-amoled-plus','lilygo-ttgo-t-display','lilygo-t-display-bar','lilygo-t-display-s3-long','m5stack-k151','espressif-esp-mosaico']
manifest=fixed(D,E+'/u235-visible-derived-depth-diagnostic-manifest.json');assert h(manifest)=='5b300005b8e09a309a67e2b89a8ffb3b93bc29ad904dd298f64c2a40249b9096';man=json.loads(manifest)
for id in ids:
 path=f'web/platform/assets/{id}/model.json'
 if id==ids[0]:
  for r in man['afterFiles']:
   b=fixed(D,E+'/'+r['source']);assert len(b)==r['bytes']and h(b)==r['sha256'];put(r['path'],b,{'commit':D,'path':E+'/'+r['source']})
  b=(W/path).read_bytes()
 else:b,origin=material(path);put(path,b,origin)
 m=json.loads(b)
 for name in sorted(set([m['binary']]+textures(m))):
  p=f'web/platform/assets/{id}/{name}'
  if any(r['path']==p for r in rows):continue
  bb,origin=material(p);assert m.get('artifacts',{}).get(name,h(bb))==h(bb);put(p,bb,origin)
 kind,definition=next((k,x)for k,c in catalogs.items()for x in c['items']if x['id']==id);cases.append({'id':id,'kind':kind,'definition':definition,'modelSha256':h(b)})
for name in ['u235-visible-derived-depth-diagnostic-manifest.json','u235-derived-depth-classification-draft.json','u235-derived-depth-png-draft.json','u235-change-plan-draft.json']:
 put('target/derived-photo-occlusion/producer-'+name,fixed(D,E+'/'+name),{'commit':D,'path':E+'/'+name})
assert h(a.raw_tar.read_bytes())=='7f44f3a117fa6c2ba2cc8d29bbcb904ccd6e1cb203eeb2c773f32d33a781e378'
expected={r['path']:r for r in man['privateNumericalReceipts']['files']}
with tarfile.open(a.raw_tar,'r:gz')as t:
 for member in t.getmembers():
  assert member.isfile()and member.name in expected;r=expected[member.name];b=t.extractfile(member).read();assert len(b)==r['bytes']and h(b)==r['sha256'];put('target/derived-photo-occlusion/raw/'+member.name,b,{'fixedArchiveSha256':h(a.raw_tar.read_bytes()),'path':member.name})
(O/'cases.json').write_text(json.dumps({'baseCoreCommit':BASE,'cases':cases},indent=2)+'\n');(O/'source-inputs.json').write_text(json.dumps({'baseCoreCommit':BASE,'producerCommit':D,'files':rows,'onlyOwnedRuntimeCopies':True,'CADOriginalsNotCopied':True},indent=2)+'\n');print('prepared',len(cases),'models',len(rows),'fixed files')
