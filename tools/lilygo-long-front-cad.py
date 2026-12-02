#!/usr/bin/env python3
"""Separate the actual supplier display glass/LCM and inspect the source bearing.

The optional case is not borrowed into the photographed BASIC variant. This
script exports only a draft: the hidden PCB bearing discrepancy stays explicit.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakePrism
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt,gp_Vec
def load():
 spec=importlib.util.spec_from_file_location('long_cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def write(p,v):p.write_text(json.dumps(v,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;cad=load();reg=json.loads((r/'source-registration.json').read_text());basic=cad.shapes(r/'sources/H685-PCB-3D.stp');full=cad.shapes(r/'sources/T-Display-S3-Long-Shell.stp');T=np.array(reg['fineBoardToBasicAssemblyMatrixRows']);D=np.array(reg['displayModuleToBasicAssemblyMatrixRows']);source=full[0];source_volume=cad.volume(source);out=[];cache={}
 # A trial BRep Boolean split lost .077185mm3; retain that negative in
 # front-source-split-probe.json. Partition the original native triangles
 # instead. No source triangle crosses the actual Z=3.4 interface.
 audit=json.loads((r/'native-full-export-audit.json').read_text());native_path=a.cache_dir/audit['cacheFilename'];assert hashlib.sha256(native_path.read_bytes()).hexdigest()==audit['cacheSha256'];native=np.load(native_path)['0'].reshape(-1,3,6);area=np.linalg.norm(np.cross(native[:,1,:3]-native[:,0,:3],native[:,2,:3]-native[:,0,:3]),axis=1);native=native[(area>2e-12)&(np.linalg.norm(native[:,0,3:],axis=1)>.5)];lo=native[:,:,2].min(1);hi=native[:,:,2].max(1);assert not np.any((lo<3.4-1e-6)&(hi>3.4+1e-6));is_glass=lo>=3.4-1e-6;restored=np.empty_like(native)
 for name,mask in [('display-native-glass',is_glass),('display-native-lcm-and-plain-flex',~is_glass)]:
  restored[mask]=native[mask];v=native[mask].reshape(-1,6).copy();v[:,:3]+=D[:3,3];cache[name]=v;out.append({'name':name,'sourceComponent':0,'nativeTriangleCount':int(mask.sum()),'boundsBasicAssemblyMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()],'nativeOuterSurfaceRetained':True,'sourcePartitionInterfaceZMm':3.4,'notAnIndependentClosedBrepVolume':True})
 assert np.array_equal(restored,native)
 # Extruding the actual carrier rear face into the supplier thickness gap is
 # a bounded candidate only. It is not claimed to be an OEM spacer/adhesive.
 e=TopExp_Explorer(basic[13],TopAbs_FACE);rear=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());gap=reg['carrierRearZRawMm']-reg['fineBoardFrontZRawMm'];assert .37<gap<.38;candidate=BRepPrimAPI_MakePrism(rear,gp_Vec(0,0,-gap)).Shape();assert BRepCheck_Analyzer(candidate).IsValid();cache['unqualified-carrier-thickness-gap-candidate']=cad.array(candidate,True)
 pairs=[]
 targets=[('fine-'+str(i),cad.move(s,T))for i,s in enumerate(full)if i>=35 and i not in [267,268]]+ [('basic-'+str(i),basic[i])for i in range(1,29)]
 cb=cad.bounds(candidate)
 for name,s in targets:
  b=cad.bounds(s)
  if min(np.minimum(cb[1],b[1])-np.maximum(cb[0],b[0]))<=1e-7:continue
  pairs.append({'part':name,'intersectionMm3':cad.common(candidate,s)})
 cp=a.cache_dir/'long-front-derived.npz';a.cache_dir.mkdir(exist_ok=True);np.savez_compressed(cp,**cache)
 record={'sourceDisplayVolumeMm3':source_volume,'sourceDisplayModuleToBasicAssemblyMatrixRows':D.tolist(),'sourceNativeDisplayParts':out,'allEffectiveSourceTrianglesRestoredByteExactInOriginalOrder':bool(np.array_equal(restored,native)),'nativeDisplayVsNativeCarrierIntersectionMm3':cad.common(cad.move(source,D),basic[13]),'sourceLcmFootprintMm':[25.72,88.83],'manufacturerDrawingAaMm':[23.22,82.56],'manufacturerDrawingVaMm':[23.82,83.16],'manufacturerDrawingPixelMatrix':[180,640],'pixelPitchMm':[23.22/180,82.56/640],'aaZBasicAssemblyMm':3.4+D[2,3]+.005,'glassBackZBasicAssemblyMm':3.4+D[2,3],'glassFrontZBasicAssemblyMm':out[0]['boundsBasicAssemblyMm'][1][2],'boardCarrierThicknessGapMm':gap,'gapCandidateBasis':'Actual carrier rear native face extruded to detailed PCB front; purely estimated compensation for two supplier PCB thickness representations. Not an identified OEM part, adhesive, BOM or physical assembly acceptance. Must reject if it collides with source geometry.','gapCandidateVolumeMm3':cad.volume(candidate),'gapCandidateCandidatePairs':pairs,'gapCandidatePositivePairs':[q for q in pairs if q['intersectionMm3']>1e-6],'cacheFilename':cp.name,'cacheSha256':hashlib.sha256(cp.read_bytes()).hexdigest(),'wholeAssemblyQualified':False,'optionalCaseNotAdopted':True};write(r/'front-native-split-and-bearing-draft.json',record);print('FRONT all native source triangles retained byteexact; candidate gap',gap,'mm; candidate positive pairs',len(record['gapCandidatePositivePairs']),'not assembly acceptance',flush=True)
if __name__=='__main__':main()
