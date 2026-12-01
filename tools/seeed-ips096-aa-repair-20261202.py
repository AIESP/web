#!/usr/bin/env python3
"""Repair the0.96 LCD physical AA; native CAD/anchors remain byte-identical.

Use the retained source snapshot listed in ips096-targets.json. Requires numpy
and cadquery-ocp7.8.1.1. Only caller-owned evidence/payload is written.
"""
import argparse,copy,hashlib,json,pathlib,shutil
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();e=a.evidence;pid='seeed-xiao-ips-096';d=a.source_root/'web/platform/assets'/pid
read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
t=read(e/'ips096-targets.json');receipt=read(e/'ips096-lcd-source-receipt.json');assert receipt['sha256']==t['sourcePdfSha256']
existing=read(e/'ips096-change-plan.json') if (e/'ips096-change-plan.json').exists() else None;afterhash={v['path']:v['afterSha256'] for v in existing['files'][0]['files']} if existing else {}
for f in t['baselineFiles']:
 assert sha(a.source_root/f['path']) in [f['sha256'],afterhash.get(f['path'])],'Source snapshot changed: '+f['path']
 if f['path'].endswith(('model.json','model-plan.json','source-manifest.json')):
  saved=e/'baseline'/f['path'];saved.parent.mkdir(parents=True,exist_ok=True)
  if not saved.exists():assert sha(a.source_root/f['path'])==f['sha256'];shutil.copyfile(a.source_root/f['path'],saved)
  assert sha(saved)==f['sha256'],'Baseline fixture changed'
base=e/'baseline/web/platform/assets'/pid;m=read(base/'model.json');old=copy.deepcopy(m);plan=read(base/'model-plan.json');sources=read(base/'source-manifest.json');M=np.array(plan['matrixRows']);reader=STEPControl_Reader();assert reader.ReadFile(str(d/'source.stp'))==1;reader.TransferRoots();root=reader.OneShape();shapes=[]
for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(root,kind) if avoid is None else TopExp_Explorer(root,kind,avoid)
 while ex.More():shapes.append(ex.Current());ex.Next()
measured={}
for name,index in t['nativeSourceComponents'].items():
 b=Bnd_Box();BRepBndLib.AddOptimal_s(shapes[index],b,False,False);q=b.Get();v=np.array([[x,y,z,1] for x in [q[0],q[3]] for y in [q[1],q[4]] for z in [q[2],q[5]]]).dot(M.T);measured[name]={'component':index,'nativeBoundsMm':[list(q[:3]),list(q[3:])],'assembledBoundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]}
aa=measured['activeFace']['assembledBoundsMm'];lcm=measured['LCMFrontLayer']['assembledBoundsMm'];assert np.allclose(np.array(aa[1])[:2]-aa[0][:2],t['activeAreaMm'],atol=1e-6);assert np.allclose(np.array(lcm[1])[:2]-lcm[0][:2],t['LCMOutlineMm'],atol=1e-6);assert abs(lcm[1][2]-lcm[0][2]-t['LCMFrontLayerThicknessMm'])<1e-6;assert abs(aa[1][2]-lcm[1][2])<1e-6
before=copy.deepcopy(m['presentation']['screen']);assert before['sizeMm']==[t['knownBefore']['widthMm'],t['knownBefore']['heightMm']];center=(np.array(aa[0])+aa[1])/2;after={'sizeMm':t['activeAreaMm'],'positionMm':[float(center[0]),float(center[1]),float(aa[1][2]+t['runtimeRenderOffsetMm'])],'basis':'independent-manufacturer-LCD-AA-and-native-CAD-registration','sourceIds':['official-cad',receipt['id']],'notes':'0096A001 datasheetp4/p10 specifies10.80x21.70mm AA and80x160 pixels with0.135x0.1356mm pixel pitch. Physical pixels are not square. Runtime framebuffer fills the actual AA without changing framebuffer resolution or source CAD. Native front plane plus0.02mm render offset. Native2mm rear layer1177 is outside the datasheet1.5mm module thickness and remains an unresolved CAD layering issue; no whole stack certification.'};assert np.allclose(before['positionMm'],after['positionMm'],atol=1e-6)
source={k:v for k,v in receipt.items() if k not in ['retention','sourceRole']};source.update(status='fetched',notes='Independent original LCD table/drawing. Raw PDF retained in task output; numeric/source receipt public, no duplicate raw CAD or bitmap.');plan['sources']=[s for s in plan['sources'] if s['id']!=source['id']]+[source];sources=[s for s in sources if s['id']!=source['id']]+[source];m['provenance']['sources']=[s for s in m['provenance']['sources'] if s['id']!=source['id']]+[source]
note='LCD0096A001 physical AA10.80x21.70mm and pixel pitch0.135x0.1356mm are independently specified; a80x160 framebuffer must not force the physical pane to a square-pixel aspect. Heights/assembly remain native CAD, render offset0.02mm is not a manufacturing tolerance.'
for obj in [m,plan]:obj['presentation']['screen']=copy.deepcopy(after);obj['limitations']=[x for x in obj['limitations'] if '0.96-inch active aperture' not in x]+[note]
dest=e/'payload/web/platform/assets'/pid;write(dest/'model-plan.json',plan);write(dest/'source-manifest.json',sources);m['artifacts']['model-plan.json']=sha(dest/'model-plan.json');m['artifacts']['source-manifest.json']=sha(dest/'source-manifest.json');write(dest/'model.json',m)
assert old['parts']==m['parts'] and old['derivedParts']==m['derivedParts'] and old['connectorAnchors']==m['connectorAnchors'];assert old['artifacts']['geometry.bin']==m['artifacts']['geometry.bin']==sha(d/'geometry.bin')
def margins(s):
 x,y,_=s['positionMm'];w,h=s['sizeMm'];return {'left':x-w/2-lcm[0][0],'right':lcm[1][0]-x-w/2,'top':lcm[1][1]-y-h/2,'bottom':y-h/2-lcm[0][1]}
actual=margins(after);assert all(abs(actual[k]-t['edgeMarginsMm'][k])<1e-6 for k in actual)
files=[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha(base/f),'afterSha256':sha(dest/f)} for f in ['model.json','model-plan.json','source-manifest.json']];write(e/'ips096-change-plan.json',{'schemaVersion':1,'baselineCoreCommit':'af03fec4','files':[{'productId':pid,'files':files,'status':'source-confirmed-physical-AA-height-repair'}],'unchangedFiles':[f for f in t['baselineFiles'] if f['path'].endswith(('geometry.bin','source.stp'))],'catalogChanges':[],'reason':'Previous square-pixel aspect fit left0.05mm of actual AA uncovered on top and bottom; original datasheet specifies unequal physical pixel pitches.'});write(e/'ips096-source-registration.json',{'schemaVersion':1,'productId':pid,'sourcePdfSha256':t['sourcePdfSha256'],'sourcePages':t['sourcePages'],'method':'Independent manufacturer table/drawing compared to exact source CAD topology via OCP AddOptimal and retained rigid matrix; no scale/geometry changes','matrixRows':M.tolist(),'sourceBodies':measured,'independentTargets':{k:t[k] for k in ['activeAreaMm','pixelCount','pixelPitchMm','LCMOutlineMm','LCMFrontLayerThicknessMm','edgeMarginsMm','drawingGeneralToleranceMm','numericExportToleranceMm']},'beforeScreen':before,'afterScreen':after,'beforeFourEdgesMm':margins(before),'afterFourEdgesMm':actual,'sourceAAFrontZMm':aa[1][2],'framebufferRenderOffsetMm':after['positionMm'][2]-aa[1][2],'displayInspectionGroup':next(g for g in m['presentation']['inspectionGroups'] if 'live-display'in g['parts']),'unchangedGeometrySha256':sha(d/'geometry.bin'),'beforeModelSha256':sha(base/'model.json'),'afterModelSha256':sha(dest/'model.json'),'remaining':['Complete same-view whole-board photo overlay and other package/contact/exterior-connector gaps stay in the48-target queue.','No electrical, firmware, pin-order or manufacturing fit certification.']});print(json.dumps({'productId':pid,'beforeHeightMm':before['sizeMm'][1],'afterHeightMm':after['sizeMm'][1],'AAUncoveredBeforeTopBottomMm':(after['sizeMm'][1]-before['sizeMm'][1])/2,'afterEdgesMm':actual,'geometryUnchanged':True}))
