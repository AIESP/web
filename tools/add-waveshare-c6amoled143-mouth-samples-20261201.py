#!/usr/bin/env python3
"""Derive compound header observation points from native front-face hole loops."""
import argparse,collections,gzip,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--rear-evidence',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-c6-touch-amoled-1-43-b';base=a.rear_evidence/'payload/web/platform/assets'/id;out=a.output/'payload/web/platform/assets'/id
 assert sha(base/'model.json')=='5acb228c0814b601fa3ded68393fed77921c50aa13d2f0f2bf00862cdd570c7b';m=json.loads((base/'model.json').read_text());plan=json.loads((base/'model-plan.json').read_text());assert sha(base/'model-plan.json')==m['artifacts']['model-plan.json'];assert sha(base/m['binary'])==m['artifacts'][m['binary']];data=np.frombuffer(gzip.decompress((base/m['binary']).read_bytes()),dtype='<f4');write(a.output/'before/model.json',m);write(a.output/'review-catalog-plan.json',json.loads((a.rear_evidence/'catalog-change-plan.json').read_text()))
 helper=Path(__file__).with_name('correct-waveshare-usb-mouth-slice-20261201.py');spec=importlib.util.spec_from_file_location('sl',helper);sl=importlib.util.module_from_spec(spec);spec.loader.exec_module(sl);proof=[]
 for anchor in m['connectorAnchors']:
  if not anchor['id'].startswith('gpio-front-'):continue
  p=next(p for p in m['parts']if p['name']==anchor['parentPart']);v=data[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6);z=float(v[:,2].min());t=v[:,:3].reshape(-1,3,3);t=t[np.max(abs(t[:,:,2]-z),axis=1)<1e-5];counts=collections.Counter()
  for tri in t:
   for i in range(3):counts[tuple(sorted([tuple(np.round(tri[i,:2].astype(float),5)),tuple(np.round(tri[(i+1)%3,:2].astype(float),5))]))]+=1
  adj=collections.defaultdict(set)
  for(x,y),count in counts.items():
   if count==1:adj[x].add(y);adj[y].add(x)
  assert all(len(n)==2 for n in adj.values());todo=set(adj);loops=[]
  while todo:
   q=[todo.pop()];comp=[]
   while q:
    point=q.pop();comp.append(point)
    for nxt in adj[point]&todo:todo.remove(nxt);q.append(nxt)
   points=np.array(comp);lo=points.min(axis=0);hi=points.max(axis=0);loops.append({'boundsMm':[lo.tolist(),hi.tolist()],'centerMm':((lo+hi)/2).tolist(),'vertices':len(points),'areaBoundsMm2':float(np.prod(hi-lo))})
  loops.sort(key=lambda l:l['areaBoundsMm2'],reverse=True);outer=loops.pop(0);assert len(loops)==8;loops.sort(key=lambda l:(l['centerMm'][1],l['centerMm'][0]));samples=[];checks=[]
  for loop in loops:
   assert loop['vertices']==4 and abs(loop['areaBoundsMm2']-2.56)<1e-5
   x,y=loop['centerMm'];inside=z+.02;xc=sl.z_crossings(v[:,[1,2,0,4,5,3]],y,inside);yc=sl.z_crossings(v[:,[0,2,1,3,5,4]],x,inside)
   for dx,dy in [(0,0),(-.25,0),(.25,0),(0,-.25),(0,.25)]:
    point=[x+dx,y+dy,z];zs=sl.z_crossings(v,point[0],point[1]);assert not any(z-1e-5<=hit<=inside for hit in zs);samples.append(point)
   checks.append({'loop':loop,'inwardZmm':inside,'xCrossingsAtCenterYmm':xc,'yCrossingsAtCenterXmm':yc,'centerZIntersectionsMm':sl.z_crossings(v,x,y)})
  assert len(samples)==40;anchor['mouthViewSamplesMm']=samples;proof.append({'id':anchor['id'],'parentPart':anchor['parentPart'],'sourceFaceZmm':z,'coplanarSourceTriangles':len(t),'edgeJoinRoundingDecimals':5,'outerBoundary':outer,'innerHoles':checks,'sampleCount':len(samples),'datumRemainsPlasticBridge':True,'sampleUnits':'absolute parentPart local millimetres, not anchor offsets','samplePattern':'actual loop center plus four0.25mm internal offsets at the source lip plane','carrierIgnoredForVisibility':False})
 plan['connectorAnchors']=m['connectorAnchors'];plan['compoundMouthViewPostprocess']={'builder':'tools/'+Path(__file__).name,'inputModelSha256':sha(base/'model.json'),'scope':'2x4 compound header finite aperture observation only; datum, carrier, normal, geometry, catalog and original fit limitations unchanged'};write(out/'model-plan.json',plan);m['artifacts']['model-plan.json']=sha(out/'model-plan.json');m['provenance']['compoundMouthViewPostprocess']={'builder':'tools/'+Path(__file__).name,'builderSha256':sha(Path(__file__)),'inputModelSha256':sha(base/'model.json'),'helper':'tools/'+helper.name,'helperSha256':sha(helper)};write(out/'model.json',m)
 write(a.output/'source-checks.json',{'inputRearBatch':'c4c59733','modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'unchangedGeometrySha256':m['artifacts'][m['binary']],'sourceDerivedApertures':proof,'sampleCount':sum(p['sampleCount']for p in proof),'notVerified':['individual electrical contact ordering/pin1','full insertion or mating','sidewallUSB/TF/UART/I2C openings and actuators','current revision/native depth conflict','all viewpoints/real optical or physical hardware']})
 write(a.output/'asset-change-plan.json',{'files':[{'path':f'web/platform/assets/{id}/{f}','inputFrozenSha256':sha(base/f),'outputSha256':sha(out/f),'bytes':(out/f).stat().st_size,'payload':f'payload/web/platform/assets/{id}/{f}'}for f in ['model.json','model-plan.json']],'inputRearBatch':'c4c59733','unchangedGeometrySha256':m['artifacts'][m['binary']],'catalogChanges':False,'sourceChanges':False,'scope':'Apply only after exact rear increment; do not overwrite any newer material change.'});print(json.dumps({'modelSha256':sha(out/'model.json'),'planSha256':sha(out/'model-plan.json'),'samples':sum(p['sampleCount']for p in proof)}))
if __name__=='__main__':main()
