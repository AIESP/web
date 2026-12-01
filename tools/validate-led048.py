#!/usr/bin/env python3
"""Draft2020 strict records, source/derivative identities, offline bytes and alpha support.

All nonzero alpha texel centres and four clamped texel corners are checked, not
a passing percentage. Supports are the actual exported float32 horizontal box
faces; the two carrier meshes form a continuous union at the focus partition.
"""
import argparse,datetime,hashlib,json,math,importlib.metadata
from pathlib import Path
import numpy as np
from PIL import Image
from jsonschema import Draft202012Validator,FormatChecker
from referencing import Registry,Resource
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-rgb-led-strip-a093','m5stack-unit-rgb-led-strip-a093-b','m5stack-unit-rgb-led-strip-a093-c']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def put(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--offline',type=Path,required=True);ap.add_argument('--write',type=Path,required=True);a=ap.parse_args();schema=ROOT/'web/platform/schemas';reg=Registry().with_resources((p.name,Resource.from_contents(json.load(open(p))))for p in schema.glob('*.json'));validator=lambda name:Draft202012Validator(json.load(open(schema/name)),registry=reg,format_checker=FormatChecker());catalog=json.load(open(ROOT/'research/batch48-entries.json'));validator('catalog.schema.json').validate(catalog);kv=validator('knowledge.schema.json');rows=[]
 for id in IDS:
  folder=ROOT/'web/platform/assets'/id;m=json.load(open(folder/'model.json'));plan=json.load(open(folder/'model-plan.json'));kbpath=ROOT/'web/platform/knowledge'/str(id+'.json');kb=json.load(open(kbpath));kv.validate(kb);sourceplan=json.load(open(folder/'source-plan.json'));sources={s['id']:s for s in kb['sources']};raw=0;derivatives=[]
  for asset in kb['assets']:
   s=sources[asset['sourceId']];p=ROOT/'web/platform'/asset['localUrl'];actual=sha(p)
   assert datetime.datetime.fromisoformat(s['fetchedAt'])<=datetime.datetime.fromisoformat(kb['updatedAt']);assert asset['url']==s['url']
   if actual==s['sha256']:assert p.stat().st_size==s['bytes'];raw+=1
   else:
    archive=sourceplan['sourceArchives'][s['id']];assert actual==archive['sha256']and s['sha256']==archive['originalHttpSha256']and s['bytes']==archive['originalBytes']and actual in s['notes'];derivatives.append({'sourceId':s['id'],'originalHttpSha256':s['sha256'],'archiveSha256':actual,'method':archive['method']})
  def refs(node):
   if isinstance(node,list):
    for v in node:refs(v)
   elif isinstance(node,dict):
    for k,v in node.items():
     if k=='sourceIds':assert all(s in sources for s in v),(id,k,v)
     elif k=='sourceId'and v is not None:assert v in sources,(id,k,v)
     else:refs(v)
  refs(kb);refs(m);refs(plan)
  files=[]
  for name,expected in m['artifacts'].items():
   assert sha(folder/name)==expected and(folder/name).read_bytes()==(a.offline/id/name).read_bytes(),name;files.append({'file':name,'sha256':expected,'bytes':(folder/name).stat().st_size})
  assert(folder/'model.json').read_bytes()==(a.offline/id/'model.json').read_bytes()
  values=np.fromfile(folder/'geometry.bin',dtype='<f4').reshape(-1,6);parts={p['name']:p for p in m['parts']};domains={}
  for name in ['pcb-main','pcb-main-remainder']+[p['name']for p in m['parts']if p['name'].startswith('led-package-')]:
   part=parts[name];v=values[part['byteOffset']//24:part['byteOffset']//24+part['vertexCount'],:3];domains[name]=[v.min(0),v.max(0)]
  alpha=[];cache={}
  for label in m['derivedParts']:
   assert label['kind']=='label';file=label['texture'];image=cache.setdefault(file,np.array(Image.open(folder/file).convert('RGBA')));h,w=image.shape[:2];ys,xs=np.nonzero(image[:,:,3]>0);g=label['geometry'];width,height=g['sizeMm'];cx,cy,cz=g['centerMm'];back=abs(g['rotation'][1]-math.pi)<1e-8;R=np.diag([-1,1,-1])if back else np.eye(3);assert back or g['rotation']==[0,0,0]
   local=np.stack([(xs+.5)/w*width-width/2,height/2-(ys+.5)/h*height,np.zeros(len(xs))],axis=1)
   # Full image UV is unchanged; support tests use every nonzero texel footprint.
   samples=[local]
   for dx,dy in [(-.5,-.5),(-.5,.5),(.5,-.5),(.5,.5)]:
    xx=np.clip(xs+.5+dx,0,w);yy=np.clip(ys+.5+dy,0,h);samples.append(np.stack([xx/w*width-width/2,height/2-yy/h*height,np.zeros(len(xs))],axis=1))
   p=np.concatenate(samples)@R.T+np.array([cx,cy,cz]);names=['pcb-main','pcb-main-remainder']if label['id'].startswith('pcb-cell-photo-')else[label['supportPart']];covered=np.zeros(len(p),bool);gaps=np.full(len(p),np.inf);overflow=np.full(len(p),np.inf)
   for name in names:
    low,high=domains[name];inside=(p[:,0]>=low[0]-2e-5)&(p[:,0]<=high[0]+2e-5)&(p[:,1]>=low[1]-2e-5)&(p[:,1]<=high[1]+2e-5);covered|=inside;plane=low[2]if back else high[2];gaps=np.minimum(gaps,np.where(inside,np.abs(p[:,2]-plane),np.inf));outside=np.max(np.maximum(np.maximum(low[:2]-p[:,:2],p[:,:2]-high[:2]),0),axis=1);overflow=np.minimum(overflow,outside)
   assert covered.all(),(id,label['id'],int((~covered).sum()),float(overflow.max()));limit=.04001 if back else .01501;assert gaps.max()<=limit,(label['id'],gaps.max())
   alpha.append({'label':label['id'],'texture':file,'nonzeroAlphaTexels':len(xs),'centerAndClampedCornerSamples':len(p),'unsupportedSamples':0,'maximumGapMm':float(gaps.max()),'maximumOverflowMm':float(overflow.max()),'supportParts':names,'method':'All nonzero alpha centres +4clamped corners against union of actual float32 FPC faces or actual package face; no holes/bridge/backing introduced.'})
  actual=json.load(open(ROOT/'docs/platform/evidence/led048-assembly'/str(id+'.json')));assert actual['modelSha256']==sha(folder/'model.json')
  rows.append({'id':id,'modelSha256':sha(folder/'model.json'),'knowledgeSha256':sha(kbpath),'strictSchema':'Draft2020-12+FormatChecker passed','rawSourceArchiveChecks':raw,'explicitPublicDerivatives':derivatives,'offlineCompared':len(files)+1,'artifactRows':files,'alphaSupport':alpha,'nonzeroSupportSamples':sum(r['centerAndClampedCornerSamples']for r in alpha),'unsupportedSamples':0,'actualThreeContacts':len(actual['contacts']),'exactObjectForeignNegatives':actual['negative'],'publicFocus':actual['publicFocus']})
 report={'schemaVersion':'1','checkedAt':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'baseCommit':'9110fbb3614594c79d23c9ab2c6dc45d699f2946','records':rows,'offlineCompared':sum(r['offlineCompared']for r in rows),'nonzeroSupportSamples':sum(r['nonzeroSupportSamples']for r in rows),'unsupportedSamples':0,'versions':{p:importlib.metadata.version(p)for p in ['numpy','Pillow','opencv-python-headless','trimesh','shapely','jsonschema']},'scope':'Static bounded visual-only source knowledge; no hardware-fit/browserGPU/photo-fit/guest acceptance.'};put(a.write,report);print(json.dumps({k:report[k]for k in ['offlineCompared','nonzeroSupportSamples','unsupportedSamples','versions']}))
if __name__=='__main__':main()
