#!/usr/bin/env python3
"""Independent source-prefix, source-aperture outward-ray and anchor checks for P4 edge sockets."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text())
def ray(a,start,direction,near=1e-5):
 t=a[:,:3].reshape(-1,3,3).astype(float);p=t[:,0];e1=t[:,1]-p;e2=t[:,2]-p;d=np.array(direction,dtype=float);h=np.cross(d,e2);det=np.einsum('ij,ij->i',e1,h);ok=abs(det)>1e-10;iv=np.divide(1.,det,out=np.zeros_like(det),where=ok);s=np.array(start)-p;u=np.einsum('ij,ij->i',s,h)*iv;q=np.cross(s,e1);v=q@d*iv;dist=np.einsum('ij,ij->i',e2,q)*iv;good=ok&(u>=-1e-8)&(v>=-1e-8)&(u+v<=1+1e-8)&(dist>near);return sorted(dist[good].tolist())
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--base-model',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;old=read(a.base_model);dest=r/'payload/web/platform/assets/lilygo-t-display-p4';m=read(dest/'model.json');buf=(dest/'geometry.bin').read_bytes();before=(a.base_model.parent/old['binary']).read_bytes();assert buf[:len(before)]==before;assert m['parts'][:len(old['parts'])]==old['parts'];assert m['presentation']['screen']==old['presentation']['screen'];v=np.frombuffer(buf,dtype='<f4').reshape(-1,6);assert np.isfinite(v).all()and max(abs(np.linalg.norm(v[:,3:],axis=1)-1))<1e-5;parts={p['name']:p for p in m['parts']}
 def actual(name):
  p=parts[name];return v[p['byteOffset']//24:p['byteOffset']//24+p['vertexCount']]
 source=np.concatenate([actual(p['name'])for p in old['parts']if p.get('sourceComponents')]);source_rays=[]
 for anchor in m['connectorAnchors']:
  assert anchor['parentPart']in parts and anchor['allowConnections']is False;assert abs(np.linalg.norm(anchor['normal'])-1)<1e-8;assert abs(np.dot(anchor['normal'],anchor['tangent']))<1e-8
  for p in anchor['mouthViewSamplesMm']:
   hits=ray(source,p,anchor['normal']);assert not hits,'Native structure outside mouth';source_rays.append({'id':anchor['id'],'pointMm':p,'nativeStructureOutwardHit':False})
 assert len(source_rays)==36
 b=read(r/'browser/checks.json');assert b['modelSha256']==sha(dest/'model.json')and b['geometrySha256']==sha(dest/'geometry.bin')and not b['pageErrors']and b['falseClearCount']==0;assert len(b['mapping'])==24 and len(b['finite'])==12;assert all(c['visible']and c['plannerClear']and c['targetIgnore']is None for row in b['finite']for c in row['checks']);assert sum(len(c['sampleRays'])for row in b['finite']for c in row['checks'])==432
 cavities=[];allparts=np.concatenate([actual(p['name'])for p in m['parts']])
 for id in ['usb-c-high-speed','usb-c-basic']:
  anchor=next(x for x in m['connectorAnchors']if x['id']==id);p=np.array(anchor['positionMm']);n=np.array(anchor['normal']);t=np.array(anchor['tangent']);up=np.cross(n,t)
  for label,height,expected in [('tongue',0,6.),('rim',1.4,5.)]:
   hits=ray(allparts,p+n*5+up*height,-n);assert hits and abs(hits[0]-expected)<.002;cavities.append({'id':id,'ray':label,'firstHitDistanceMm':hits[0],'expectedMm':expected})
  hits=ray(allparts,p+n*5+up*.9,-n);assert not hits or hits[0]>8.499;cavities.append({'id':id,'ray':'open-channel','clearDepthBehindMouthMm':3.499,'laterGeometryHitMm':hits[0]if hits else None})
 result={'status':'PASS source-constrained socket visual drafts; hidden mounts and six sideports pending','beforeModelSha256':sha(a.base_model),'afterModelSha256':sha(dest/'model.json'),'afterGeometrySha256':sha(dest/'geometry.bin'),'allBaseGeometryBytesRetained':len(before),'allBasePartsUnchanged':len(old['parts']),'screenAndHoleUnchanged':True,'nativeOutwardSourceRays':source_rays,'sourceCaseMouthBases':{'mmcx':'Source9cylinders668/673/674/679, R1.95 axesX10.940754/−12.459246 Z5.007150; casing outerY53.9946, estimated flush metal rimY54.0','c6-uart':'Source9corners661/663/665/667:6.9×3.5window centerX−13.454316/Z−2.992850; CNC1 ZX-SH1.0-4PWT, photo6 roles/order','usb-c':'Source9cylinderpairs123/125/127/517 and523/525/527/529;9.34×3.56two capsule windows, centresX11.94/0,Z−3.02285; factory rolesbasic/highspeed','audio':'Source9face102R3 axisX−11.5/Z−4.44285 and native board edge cutout; socket envelope R2.95 approximate'},'actualFiniteFrames':72,'actualSampleRays':432,'actualCatalogCarrierMappings':24,'falseClearCount':0,'targetIgnore':None,'allGeometryTypeCCavityRays':cavities,'MMCX2Role':'Unresolved across exact public source versions, no RF route asserted','physicalPermissions':False,'remainingSixSidePorts':['micro-sd','two-side-SH1.0','GPIO2x8','USB-A','Ethernet']};(r/'independent-checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print('P4 edge sockets independent checks PASS:36source rays/72frames/432sample rays/24mappings')
if __name__=='__main__':main()
