from pathlib import Path
import subprocess,json,hashlib,argparse
args=argparse.ArgumentParser(description='Copy only fixed runtime fixture assets into this owned worktree; never fetch or write source repositories.');args.add_argument('--core-repo',type=Path,required=True);args.add_argument('--material-tree',type=Path,required=True);args=args.parse_args()
W=Path(__file__).resolve().parents[2];O=W/'target/native-label-depth-bias';O.mkdir(parents=True,exist_ok=True)
MAIN=args.core_repo.resolve();PUB=args.material_tree.resolve();BASE='7292ecd1bb69dfa9d6878fe43f43c351a7fa19ad';D='e97614d85db50263613fd826b03d9bf95d6396b6';E='docs/platform/evidence/ports-m5stack-20261201'
def git(root,*args):return subprocess.check_output(['git','-C',str(root),*args],stderr=subprocess.PIPE)
def h(b):return hashlib.sha256(b).hexdigest()
def fixed(commit,path):return git(MAIN,'show',commit+':'+path)
registry={};modules={};cfg=json.loads(fixed(BASE,'config/material-workspace.json'))
for m in cfg['modules']:
 if not m.get('gitlinkPath'):continue
 brand=m['gitlinkPath'].split('/')[-1];pin=git(MAIN,'ls-tree',BASE,m['gitlinkPath']).decode().split()[2];kind=m['path'].split('/')[-1];repo=PUB/m['gitlinkPath'];mb=git(repo,'show',pin+':'+kind+'/manifest.json');assert h(mb)==m['manifestSha256'];modules[m['id']]={'repo':repo,'pin':pin,'kind':kind,'brand':brand}
 for r in json.loads(mb)['files']:registry[r['path']]=r
rows=[]
def put(path,b,origin):
 p=W/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b);rows.append({'path':path,'sha256':h(b),'bytes':len(b),'origin':origin})
def material(path):
 r=registry[path];owner=modules[r['storage']['module']];p=owner['kind']+'/'+r['storage']['path'];b=git(owner['repo'],'show',owner['pin']+':'+p);assert len(b)==r['bytes'] and h(b)==r['sha256'];return b,{'brand':owner['brand'],'commit':owner['pin'],'path':p}
def textures(m):
 out=[]
 for p in m.get('parts',[])+m.get('derivedParts',[])+m.get('derivedSurfaces',[]):
  t=p.get('texture');name=t if isinstance(t,str)else t.get('file')if isinstance(t,dict)else None
  if name:out.append(name)
 out +=[t['file']for t in m.get('textures',[])if t.get('file')]
 return sorted(set(out))
def clone_material(id):
 path=f'web/platform/assets/{id}/model.json';b,origin=material(path);put(path,b,origin);m=json.loads(b)
 for name in sorted(set([m['binary']]+textures(m))):
  p=f'web/platform/assets/{id}/{name}';bb,src=material(p);assert m.get('artifacts',{}).get(name,h(bb))==h(bb);put(p,bb,src)
 return m
catalogs={n:json.loads(fixed(BASE,'web/platform/catalog/'+n+'.json'))for n in ['products','accessories']}
ids=['lilygo-t-display-s3-amoled-plus','lilygo-ttgo-t-display','lilygo-t-display-bar','lilygo-t-display-s3-long','m5stack-k151','m5stack-u202','espressif-esp-mosaico','m5stack-chain-buzzer-u224'];cases=[]
for id in ids:
 m=clone_material(id);kind,definition=next((k,r)for k,v in catalogs.items()for r in v['items']if r['id']==id);cases.append({'id':id,'kind':kind,'definition':definition,'modelSha256':h(fixed(BASE,'config/material-workspace.json')) if False else next(r['sha256']for r in rows if r['path']==f'web/platform/assets/{id}/model.json')})
manifest=json.loads(fixed(D,E+'/u234-label-offset-diagnostic-manifest.json'));assert h(fixed(D,E+'/u234-label-offset-diagnostic-manifest.json'))=='aa27a873d693bacd58176e934ecb004eaffadd0c543888bd48b762fcdd5fb58b';old=manifest['baseDataCommit'];id='m5stack-chain-env-u234';oldmb=fixed(old,E+f'/payload-u234/platform/assets/{id}/model.json');oldm=json.loads(oldmb)
for name in sorted(set([oldm['binary']]+textures(oldm))):
 p=f'web/platform/assets/{id}/{name}';packet=E+f'/payload-u234/platform/assets/{id}/{name}'
 try:b=fixed(old,packet);origin={'commit':old,'path':packet}
 except subprocess.CalledProcessError:b,origin=material(p)
 assert oldm.get('artifacts',{}).get(name,h(b))==h(b);put(p,b,origin)
for r in manifest['sourceGeometryDataSnapshot']:
 b=fixed(D,E+'/'+r['source']);assert h(b)==r['sha256'] and len(b)==r['bytes'];put(r['path'],b,{'commit':D,'path':E+'/'+r['source']})
definition=next(x for x in catalogs['accessories']['items']if x['id']==id);cases.insert(0,{'id':id,'kind':'accessories','definition':definition,'modelSha256':manifest['dataModelSha256'],'dataSnapshotCommit':D,'notFinalKbOrAdoption':True})
for name in ['u234-label-offset-diagnostic-manifest.json','u234-label-offset-diagnostic.json','u234-native-funnel-after-draft.json']:put('target/native-label-depth-bias/producer-'+name,fixed(D,E+'/'+name),{'commit':D,'path':E+'/'+name})
core=[]
for n in ['manufacturer-model.js','scene-view.js','assembly-preview.js','model-port-anchors.js','model-inspection.js','brand-assets.js','brand-asset-config.js','vendor/three.module.min.js']:
 p='web/platform/'+n;b=(W/p).read_bytes();original=fixed(BASE,p);assert b==original or (n=='manufacturer-model.js' and h(b)=='fb297630cef2782e44f39f6da163572c3cd20e65cf274aa8816b2ab44de42d2c');core.append({'path':p,'sha256':h(b),'bytes':len(b)})
assert next(r['sha256']for r in core if r['path'].endswith('/manufacturer-model.js')) in ['52862602a72faccc27a2ef5f8ca8557a5d6031bbf3fd6e2fde9be2523ce32ca2','fb297630cef2782e44f39f6da163572c3cd20e65cf274aa8816b2ab44de42d2c']
(O/'cases.json').write_text(json.dumps({'schemaVersion':1,'baseCoreCommit':BASE,'cases':cases},ensure_ascii=False,indent=2)+'\n');(O/'source-inputs.json').write_text(json.dumps({'coreCommit':BASE,'coreFiles':core,'producerCommit':D,'inputHistory':rows,'finalFiles':list({r['path']:r for r in rows}.values()),'onlyOwnedWrites':True,'modelsKBMaterialMainPubUnmodified':True,'CADOriginalsNotCopied':True},ensure_ascii=False,indent=2)+'\n');print(json.dumps({'cases':len(cases),'runtimeInputFiles':len(rows),'logicalBytes':sum(x['bytes']for x in rows),'coreFactory':core[0]['sha256']}))
