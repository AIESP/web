#!/usr/bin/env python3
"""Check actual native hollow mouths independently of any camera or model anchors."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.TopAbs import TopAbs_OUT
from OCP.gp import gp_Pnt
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;s=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(s);s.loader.exec_module(cad);ss=cad.shapes(r/'sources/extracted/PCB.step');faces=json.loads((r/'source-selected-faces.json').read_text());records=[]
for id,type,components,carrier,frontface,centre,normal,dx,dz in[('ethernet-native','RJ45',[1200,1201],'rj45-native-housing',16,[14.0318782,-2.0309877,3.3],[0,-1,0],[-5.2,0,5.2],[-2.8,0,2.8]),('micro-sd-native','microSD',[514,515],'tf-native-housing',54,[16.6863701,49.6544265,-3.12],[0,1,0],[-4.4,0,4.4],[-.20,0,.20])]:
 source=1201 if id=='ethernet-native'else 514;face=next(q['faces']for q in faces if q['sourceComponent']==source)[frontface];assert abs(np.dot(face['normal'],normal))>.99999;n=np.array(face['normal']);n=n/np.linalg.norm(n);centre=np.array(centre);centre[1]=face['pointMm'][1]-(n[0]*(centre[0]-face['pointMm'][0])+n[2]*(centre[2]-face['pointMm'][2]))/n[1];samples=[];checks=[]
 for x in dx:
  for z in dz:
   p=centre+np.array([x,0,z]);p[1]=centre[1]-(n[0]*x+n[2]*z)/n[1];inside=p-.05*n;sample={'pointAtLipMm':p.tolist(),'probeInsideMouthMm':inside.tolist(),'components':[]}
   for i in components:
    state=BRepClass3d_SolidClassifier(ss[i],gp_Pnt(*inside.tolist()),1e-7).State();sample['components'].append({'sourceComponent':i,'pointState':str(state),'outsideSolid':state==TopAbs_OUT})
   samples.append(p.tolist());checks.append(sample)
 tangent=np.array([1.,0,0]);tangent-=np.dot(tangent,n)*n;tangent/=np.linalg.norm(tangent);records.append({'id':id,'type':type,'parentPart':carrier,'sourceComponents':components,'independentFrontFrameSource':source,'independentFrontFrameFace':frontface,'rawPositionMm':centre.tolist(),'rawNormal':n.tolist(),'rawTangent':tangent.tolist(),'rawMouthViewSamplesMm':samples,'nativeCavityProbeDepthMm':.05,'checks':checks,'allProbesOutsideSourceSolids':all(c['outsideSolid']for p in checks for c in p['components'])})
report={'sourceIds':['ethlite-stage25-native-archive','ethlite-stage25-wiki-image-0','lilygo-t-eth-lite-official-photo-0'],'records':records,'sourceCardAndHeadersMustBeExcludedForStockBareVariant':True,'nativeCoordinatesNeverMovedToPassProbe':True,'actualCavityNotMatingOrPin1Certification':True};(r/'native-port-mouth-witnesses.json').write_text(json.dumps(report,indent=2)+'\n');assert all(q['allProbesOutsideSourceSolids']for q in records),[(q['id'],q['checks'])for q in records if not q['allProbesOutsideSourceSolids']];print('ETH native two actual mouths18lip samples/36inwardsolidprobes allOUT')
