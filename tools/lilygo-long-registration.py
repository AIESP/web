#!/usr/bin/env python3
"""Recover Long's board import pose from native holes, independently check DWG.

No photograph, camera, scale fitting or anchor movement participates in this fit.
Requires the two exact manufacturer STEP supplies and the converted board DWG.
"""
import argparse,hashlib,importlib.util,itertools,json
from pathlib import Path
import numpy as np,ezdxf
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps

def load():
 spec=importlib.util.spec_from_file_location('long_cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.write_text(json.dumps(v,indent=2)+'\n')
def faces(s):
 e=TopExp_Explorer(s,TopAbs_FACE);i=0
 while e.More():
  f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());yield i,f,BRepAdaptor_Surface(f);e.Next();i+=1
def holes(s):
 out=[];details=[]
 for i,f,a in faces(s):
  if 'Cylinder'not in str(a.GetType()):continue
  c=a.Cylinder();p=c.Location();n=c.Axis().Direction();xyz=np.array([p.X(),p.Y(),p.Z()])
  if abs(c.Radius()-1)<1e-5 and abs(n.Z())>.999:
   details.append({'sourceFace':i,'radiusMm':c.Radius(),'axisPointRawMm':xyz.tolist(),'axisRaw':[n.X(),n.Y(),n.Z()]})
   if not any(np.linalg.norm(xyz[:2]-v[:2])<1e-6 for v in out):out.append(xyz)
 assert len(out)==4
 return np.array(sorted(out,key=lambda v:(v[1],v[0]))),details
def plane_z(s,normal,minimum_area):
 out=[]
 for i,f,a in faces(s):
  if 'Plane'not in str(a.GetType()):continue
  b=cad.bounds(f);g=GProp_GProps();BRepGProp.SurfaceProperties_s(f,g)
  if b[1,2]-b[0,2]<1e-6 and g.Mass()>minimum_area:
   out.append({'sourceFace':i,'zRawMm':float(b.mean(0)[2]),'areaMm2':g.Mass(),'boundsRawMm':b.tolist()})
 assert out
 return sorted(out,key=lambda q:q['zRawMm'])[0 if normal<0 else -1]

def main():
 global cad
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--board-dxf',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;cad=load();bp=r/'sources/H685-PCB-3D.stp';fp=r/'sources/T-Display-S3-Long-Shell.stp';assert sha(bp)=='bb76ef6edde68aa51031fbf84e7b7ea2e11f7d472461281566284c6f20730513';assert sha(fp)=='b3606d4a29fdadee2344c09f7086450d5b9a341e66a4293f78213b5b6de15356';basic=cad.shapes(bp);full=cad.shapes(fp);assert len(basic)==29 and len(full)==316
 bh,bd=holes(basic[0]);fh,fd=holes(full[35]);txy=np.mean(bh[:,:2]-fh[:,:2],axis=0);rear_basic=plane_z(basic[0],-1,1000);rear_fine=plane_z(full[35],-1,1000);T=np.eye(4);T[:2,3]=txy;T[2,3]=rear_basic['zRawMm']-rear_fine['zRawMm'];res=np.linalg.norm(fh[:,:2]+txy-bh[:,:2],axis=1);assert max(res)<2e-6 and abs(T[2,3])<1e-6
 doc=ezdxf.readfile(a.board_dxf);assert doc.header['$INSUNITS']==4
 # The four 2mm mounting circles are KeepOut LWPOLYLINEs; the ViaHole
 # HATCHes are small electrical vias and must not be used as these mounts.
 dh=[];dh_details=[]
 for e in doc.modelspace().query('LWPOLYLINE'):
  v=np.array(e.get_points('xyb'))
  if e.dxf.layer=='KeepOutLayer'and len(v)==2 and np.allclose(abs(v[:,2]),1)and abs(np.linalg.norm(v[1,:2]-v[0,:2])-2)<1e-5:
   dh.append(v[:,:2].mean(0));dh_details.append({'dxfHandle':e.dxf.handle,'layer':e.dxf.layer,'diameterVerticesMm':v[:,:2].tolist(),'centreMm':v[:,:2].mean(0).tolist()})
 assert len(dh)==4;dh=np.array(dh);inserts={e.dxf.name:e for e in doc.modelspace().query('INSERT')};ufl=next(v for k,v in inserts.items()if k.startswith('ANT_IPEX'));qfn=next(v for k,v in inserts.items()if k.startswith('QFN_56_7X7'));ufl_target=cad.bounds(full[258]).mean(0)[:2]+txy;options=[]
 for perm in [(0,1),(1,0)]:
  for signs in itertools.product([-1,1],repeat=2):
   R=np.eye(2)[list(perm)]*np.array(signs)[:,None];t=bh[:,:2].mean(0)-dh.mean(0) @ R.T;points=dh @ R.T+t;err=max(min(np.linalg.norm(p-bh[:,:2],axis=1))for p in points)
   if err<1e-4:options.append((np.linalg.norm(np.array(ufl.dxf.insert)[:2] @ R.T+t-ufl_target),R,t,err))
 assert len(options)==4;options.sort(key=lambda q:q[0]);score,R,dt,dres=options[0];assert score<.01 and options[1][0]>1
 heldout=np.array(qfn.dxf.insert)[:2] @ R.T+dt;qtarget=cad.bounds(full[212]).mean(0)[:2]+txy;qerr=np.linalg.norm(heldout-qtarget);assert qerr<.01
 dwg={'inputDxfSha256':sha(a.board_dxf),'sourceDwgSha256':sha(r/'sources/T-Display-S3-Long-3.4-PCB.DWG'),'insunits':4,'unit':'mm','fourNativeMountCylindersMm':bh.tolist(),'fourDwgMountCircles':dh_details,'drawingXYToNativeXY':{'matrixRows':R.tolist(),'translationMm':dt.tolist(),'determinant':float(np.linalg.det(R)),'basis':'The source board drawing is the rear view, hence a reflected 2D coordinate basis; not a negative 3D model scale.'},'mountResidualMaxMm':float(dres),'symmetryCandidates':len(options),'uflDisambiguationErrorMm':float(score),'heldOutQfnErrorMm':float(qerr),'heldOutQfnMappedCentreMm':heldout.tolist(),'heldOutQfnActualCentreMm':qtarget.tolist(),'components':[]}
 for name,e in inserts.items():
  if any(k in name for k in ['PH_2P','FPC_SMD_31','CONN_SMD_4P','HDR_SMD_30','SW_TH_','USB_C_','KEY_EDGE','ANT_IPEX','QFN_56_7X7']):dwg['components'].append({'sourceFootprintName':name,'drawingInsertionMm':list(e.dxf.insert),'rotationDegrees':e.dxf.rotation,'nativeXYMm':(np.array(e.dxf.insert)[:2] @ R.T+dt).tolist(),'isFootprintDatumNotBodyOrMouthCentroid':True})
 write(r/'source-board-dwg-registration.json',dwg)
 # Probe real duplicate switch representations after the independently fitted
 # board subgroup transform, rather than accepting the old misregistered view.
 switch=[]
 for i in [2,3,4,5]:
  for j in [267,268]:switch.append({'basicComponent':i,'fineComponent':j,'intersectionMm3':cad.common(basic[i],cad.move(full[j],T))})
 source_lcm_rear=plane_z(full[0],-1,2000);carrier_front=plane_z(basic[13],1,1000);D=np.eye(4);D[2,3]=carrier_front['zRawMm']-source_lcm_rear['zRawMm'];display_overlap=cad.common(cad.move(full[0],D),basic[13]);assert display_overlap<1e-6
 out={'sourceFiles':{p.name:{'sha256':sha(p),'bytes':p.stat().st_size}for p in[bp,fp]},'fineBoardToBasicAssemblyMatrixRows':T.tolist(),'basicMountCylinders':bd,'fineMountCylinders':fd,'registeredMountResidualsMm':res.tolist(),'basicRearFace':rear_basic,'fineRearFace':rear_fine,'basis':'Translation only from the four independent R1 mount cylinders and shared actual rear PCB plane; no scale, camera, photograph, component centroid or anchor fit. Applies only to detailed source PCB35 and its imported electronics36..315, not source mechanical items0..34.','registeredSwitchRepresentationOverlap':switch,'displayModuleToBasicAssemblyMatrixRows':D.tolist(),'sourceLcmRearFace':source_lcm_rear,'carrierFrontFace':carrier_front,'displayCarrierIntersectionMm3':display_overlap,'fineBoardFrontZRawMm':plane_z(full[35],1,1000)['zRawMm'],'carrierRearZRawMm':plane_z(basic[13],-1,1000)['zRawMm'],'hiddenBoardCarrierBearingGapNotYetRepaired':True,'wholeProductAssemblyAccepted':False}
 write(r/'source-registration.json',out);print('REGISTERED four mounts max',float(max(res)),'mm; held-out QFN',float(qerr),'mm; display/carrier overlap',display_overlap,'mm3; product not accepted',flush=True)
if __name__=='__main__':main()
