from pathlib import Path
import argparse,subprocess,json,hashlib,tarfile
p=argparse.ArgumentParser();p.add_argument('--material-tree',type=Path,required=True);p.add_argument('--d1001-tar',type=Path,required=True);a=p.parse_args();W=Path(__file__).resolve().parents[2];O=W/'target/screen-depth-bias';O.mkdir(parents=True,exist_ok=True)
def h(b):return hashlib.sha256(b).hexdigest()
def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args])
rows=[];reg={};owners={};base='b9d1e8ea800f5cd037e5d3d99ae305a88ee44356'
for m in json.loads(git(W,'show',base+':config/material-workspace.json'))['modules']:
 if m.get('profile')!='runtime' or not m.get('gitlinkPath'):continue
 pin=git(W,'ls-tree',base,m['gitlinkPath']).decode().split()[2];repo=a.material_tree/m['gitlinkPath'];mb=git(repo,'show',pin+':runtime/manifest.json');assert h(mb)==m['manifestSha256'];owners[m['id']]=(repo,pin)
 for r in json.loads(mb)['files']:reg[r['path']]=r

def put(path,b,source):
 q=W/path;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b);rows.append({'path':path,'bytes':len(b),'sha256':h(b),'source':source})
def material(path):
 r=reg[path];repo,pin=owners[r['storage']['module']];name='runtime/'+r['storage']['path'];b=git(repo,'show',pin+':'+name);assert h(b)==r['sha256'] and len(b)==r['bytes'];put(path,b,{'repository':str(repo.name),'commit':pin,'path':name});return b
ids=['seeed-reterminal-d1001','m5stack-corep4x','m5stack-k151','seeed-xiao-ips-096','lilygo-t-deck','waveshare-esp32-c6-lcd-0-85']
cat=json.loads(git(W,'show',base+':web/platform/catalog/products.json'));cases=[]
assert h(a.d1001_tar.read_bytes())=='b77b40d231cbda3cff9c930854e41dabf63868775d97c7d58f6a4accfc61213c'
with tarfile.open(a.d1001_tar) as t:
 for name in ['model.json','geometry.bin']:
  path='web/platform/assets/seeed-reterminal-d1001/'+name;b=t.extractfile(path).read();put(path,b,{'archiveSha256':h(a.d1001_tar.read_bytes()),'commit':'85355c4119cf2af597dbb6d5d31aaa5ae61095a4','path':path})
for id in ids:
 definition=next(x for x in cat['items']if x['id']==id);path='web/platform/'+definition['model']['url'].removeprefix('./');b=(W/path).read_bytes() if id==ids[0] else material(path);m=json.loads(b)
 for name in sorted(set([m['binary']]+[(x['texture']if isinstance(x.get('texture'),str)else x.get('texture',{}).get('file'))for x in m['parts']+m.get('derivedParts',[])if x.get('texture')])):
  q=str(Path(path).parent/name)
  if q not in [r['path'] for r in rows]:material(q)
 cases.append({'id':id,'definition':definition,'modelSha256':h(b),'screen':m.get('presentation',{}).get('screen')})
# Deliberately synthetic exact-coplanar carrier plus a truly nearer opaque strip.
import struct
vertices=[]
parts=[]
for name,w,hh,x,z in [('coplanar-carrier',14,10,0,0),('opaque-foreground',2,10,0,.1)]:
 start=len(vertices)*4
 for xx,yy in [(-w/2,-hh/2),(w/2,-hh/2),(w/2,hh/2),(-w/2,-hh/2),(w/2,hh/2),(-w/2,hh/2)]:vertices.extend([xx+x,yy,z,0,0,1])
 parts.append({'name':name,'role':'component','byteOffset':start,'vertexCount':6,'color':'#343b39'})
binary=struct.pack('<'+'f'*len(vertices),*vertices);path='web/platform/assets/synthetic-coplanar-display/'
put(path+'geometry.bin',binary,{'kind':'synthetic-control','generator':'tools/screen-depth-bias/prepare-inputs.py'})
m={'unit':'mm','strideFloats':6,'binary':'geometry.bin','parts':parts,'artifacts':{'geometry.bin':h(binary)},'presentation':{'screen':{'sizeMm':[12,8],'positionMm':[0,0,0]}}};b=(json.dumps(m,indent=2)+'\n').encode();put(path+'model.json',b,{'kind':'synthetic-control','generator':'tools/screen-depth-bias/prepare-inputs.py'})
cases.append({'id':'synthetic-coplanar-display','definition':{'id':'synthetic-coplanar-display','model':{'url':'./assets/synthetic-coplanar-display/model.json'},'display':{'width':120,'height':80},'runtime':{},'controls':[]},'modelSha256':h(b),'screen':m['presentation']['screen'],'synthetic':True})
(O/'inputs.json').write_text(json.dumps({'baseCoreCommit':base,'cases':cases,'files':rows},indent=2)+'\n');print('prepared',len(cases),'models',len(rows),'files')
