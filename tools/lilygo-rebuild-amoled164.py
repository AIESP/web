#!/usr/bin/env python3
"""Rebuild AMOLED 1.64 from official PCB CAD, display spec and optional assembly CAD.
The incomplete manufacturer PCB is retained; unprovided chip heights stay unknown.
"""
import argparse,gzip,hashlib,json,math
from pathlib import Path
import numpy as np
import OCP
from OCP.STEPControl import STEPControl_Reader
from OCP.IFSelect import IFSelect_RetDone
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def tessellate(path,tx):
 reader=STEPControl_Reader();assert reader.ReadFile(str(path))==IFSelect_RetDone;reader.TransferRoots();root=reader.OneShape();shapes=[]
 for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  exp=TopExp_Explorer(root,kind) if avoid is None else TopExp_Explorer(root,kind,avoid)
  while exp.More():shapes.append((exp.Current(),kind));exp.Next()
 arrays=[]
 for shape,kind in shapes:
  BRepMesh_IncrementalMesh(shape,.05,False,.2,False).Perform();rows=[];faces=TopExp_Explorer(shape,TopAbs_FACE);fl=[]
  if kind==TopAbs_FACE:fl=[shape]
  else:
   while faces.More():fl.append(faces.Current());faces.Next()
  for s in fl:
   face=(getattr(TopoDS,'Face_s',None) or TopoDS.Face)(s);loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
   if not tri:continue
   for j in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(j).Get())
    if face.Orientation()==TopAbs_REVERSED:ids.reverse()
    pts=np.array([[p.X(),p.Y(),p.Z()] for p in [tri.Node(k).Transformed(loc.Transformation()) for k in ids]]);pts=pts @ tx[:3,:3].T+tx[:3,3];norm=np.cross(pts[1]-pts[0],pts[2]-pts[0]);norm/=max(np.linalg.norm(norm),1e-20);rows.extend(np.concatenate([pts,np.tile(norm,(3,1))],axis=1))
  arrays.append(np.array(rows,dtype='<f4'))
 return arrays

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--scratch',type=Path,required=True);args=ap.parse_args();e=Path(__file__).resolve().parents[1]/'docs/platform/evidence/ports-lilygo-20261201';src=args.source_root/'web/platform/assets/lilygo-t-display-s3-amoled-1-64';old=json.loads((src/'model.json').read_text());sources={s['id']:s for s in json.loads((e/'sources/receipts.json').read_text())};cad=e/'sources/T-Display-S3-AMOLED-1.64_202607221136.step';assert sha(cad)==sources['amoled164-board-cad']['sha256'];args.scratch.mkdir(parents=True,exist_ok=True)
 old_step=args.scratch/'manufacturer-enclosure.step';old_step.write_bytes(gzip.decompress((src/'manufacturer-3D_File.stp.gz').read_bytes()));assert sha(src/'manufacturer-3D_File.stp.gz')==old['artifacts']['manufacturer-3D_File.stp.gz']
 flip=np.diag([1,-1,-1,1.]);flip[1,3]=-.575;old_tx=flip @ np.array(old['sourceTransform']['matrixRows']);new_tx=np.array([[1,0,0,12.65549969],[0,-1,0,20.57596055],[0,0,-1,-2.3],[0,0,0,1.]])
 native=tessellate(cad,new_tx);previous=tessellate(old_step,old_tx);arrays=[];parts=[]
 def add(a,name,role,color,file,indices,basis='manufacturer-cad'):
  if not len(a):raise ValueError('empty '+name)
  arrays.append(a);parts.append({'name':name,'role':role,'color':color,'basis':basis,'sourceFile':file,'sourceComponents':indices,'byteOffset':sum(x.nbytes for x in arrays[:-1]),'vertexCount':len(a),'boundsMm':[a[:,:3].min(0).tolist(),a[:,:3].max(0).tolist()]})
 file=cad.name
 for i,a in enumerate(native):
  name='pcb-main' if i==0 else 'native-component-'+str(i);role='pcb' if i==0 else 'connector' if i==9 else 'component';color='#173128' if i==0 else '#b49b68' if i==9 else '#bbbdb5' if i in [1,2,4,5,7,8] else '#343a36';add(a,name,role,color,file,[i])
 add(previous[0],'display-cover','glass','#0d1215','manufacturer-3D_File.stp.gz',[0]);add(previous[2],'usb-c-native','connector','#b2babd','manufacturer-3D_File.stp.gz',[2]);add(previous[3],'display-support','component','#262d29','manufacturer-3D_File.stp.gz',[3])
 # Only isolated source-backed connector surfaces from the optional assembly's PCB.
 a=previous[1].reshape(-1,3,6)
 for name,lo,hi in [('expansion-left',[-8.61,13.88,-5.51],[-4.39,19.9,-2.29]),('expansion-right',[4.40,13.88,-5.51],[8.63,19.9,-2.29]),('battery',[-8.46,7.49,-6.01],[-1.44,11.71,-2.29])]:
  mask=(a[:,:,:3]>=lo).all((1,2))&(a[:,:,:3]<=hi).all((1,2));add(a[mask].reshape(-1,6).copy(),name+'-native','connector','#dcd8c9','manufacturer-3D_File.stp.gz',[1],basis='manufacturer-assembly-cad-selected-connector-surfaces')
 m={k:v for k,v in old.items() if k not in ['parts','derivedParts','presentation','binaryCompression','sourceTransform','artifacts','reviewViews']};m['parts']=parts;m['binary']='geometry.bin';m['derivedParts']=[];m['id']='lilygo-t-display-s3-amoled-1-64';bounds=np.array([p['boundsMm'] for p in parts]);size=bounds[:,1].max(0)-bounds[:,0].min(0);m['dimensions']={'width':float(size[0]),'height':float(size[1]),'depth':float(size[2]),'basis':'Combined manufacturer PCB and selected assembly geometry; source transforms recorded, incomplete semiconductor heights remain unknown.'}
 m['presentation']={'bodySizeMm':size.tolist(),'screen':{'sizeMm':[21.84,35.57],'positionMm':[0,0,4.35],'cornerRadiusMm':2.8,'rotation':[0,0,0],'basis':'manufacturer-display-specification-and-source-cover','sourceIds':['amoled164-display-spec','lilygo-t-display-s3-amoled-1-64-reviewed-cad-1'],'notes':'Official AA21.84×35.57 mm with R2.8 corners; source cover front Z4.34 mm, live surface0.01 mm above to avoid z-fighting. Cover opening22.84×36.57 mm gives0.50 mm support on each edge. Position/cover assembly still photo-derived; do not claim manufacturing fit.'},'inspectionGroups':[{'id':'board','parts':[p['name'] for p in parts if p['name']not in ['display-cover','display-support']],'offsetMm':[0,0,-15],'sourceIds':['amoled164-board-cad'],'notes':'PCB, manufacturer components and selected connectors move as a single soldered assembly; missing chip geometry remains a limitation.'},{'id':'display','parts':['display-cover','display-support','live-display'],'offsetMm':[0,0,15],'sourceIds':['lilygo-t-display-s3-amoled-1-64-reviewed-cad-1','amoled164-display-spec'],'notes':'Display cover/support and live surface separate together. No manufacturer optional enclosure blocks are fitted.'}]}
 m['connectorAnchors']=[{'id':'usb-c','type':'USB-C','parentPart':'pcb-main','positionMm':[0,21.285,-1.18],'normal':[0,1,0],'tangent':[1,0,0],'sourceIds':['lilygo-t-display-s3-amoled-1-64-reviewed-cad-1'],'allowConnections':False,'basis':'manufacturer-assembly-cad','notes':'Mouth center from original assembly solid2 planar face191, transformed rigidly; exact physical mating remains unverified.'}]
 m['sourceTransform']={'matrixRows':new_tx.tolist(),'scale':1,'sourceUnit':'mm','note':'New official board source transformed rigidly; selected optional assembly parts use separate transform in reconstruction receipt.'};m['provenance']['sources'] += [sources[k] for k in ['amoled164-board-cad','amoled164-display-spec']];m['provenance']['kind']='manufacturer-cad';m['provenance']['tessellation']=f'OpenCascade {OCP.__version__}; absolute deflection0.05mm, angle0.2rad, solids plus orphan shells/faces; native mm, no scale fitting.';m['omittedComponents']=[{'sourceFile':'manufacturer-3D_File.stp.gz','sourceComponents':[4,5,6],'reason':'Optional oversized enclosure layers absent from supplied bare-product photograph; no longer mistaken for the bare device envelope.'},{'sourceFile':'manufacturer-3D_File.stp.gz','sourceComponents':[1],'reason':'Overlapping low-detail old PCB omitted; only independently selected connector surfaces retained alongside official current PCB.'}];m['limitations']=['厂家板级 CAD 仅提供 PCB、部分被动件、按钮与天线座；ESP32、存储、充电芯片等可见器件高度和封装未完整提供，当前未补造。','显示盖板与所选插座沿用同仓库装配 CAD；资料之间的批次对应仍待逐项核对。','接口插入、针序、电气、协议和固件运行尚未验证；排针焊盘、TF口及两个扩展座口沿仍待逐口校准。','删除机外debug面板与非实物壳体块，按官方有效区把真实帧缓冲贴回显示盖板；不据此宣称整机完成。']
 dest=args.output/'web/platform/assets'/m['id'];dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(b''.join(a.tobytes()for a in arrays));m['artifacts']={k:v for k,v in old['artifacts'].items() if k!=old['binary']};m['artifacts']['geometry.bin']=sha(dest/'geometry.bin');write(dest/'model.json',m)
 receipt={'id':m['id'],'status':'reconstructed-draft','originalModelSha256':sha(src/'model.json'),'modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/'geometry.bin'),'newBoardSourceMatrix':new_tx.tolist(),'selectedAssemblySourceMatrix':old_tx.tolist(),'selectedAssemblyComponents':[0,2,3],'selectedAssemblyConnectorOnlyComponent':1,'omittedEnclosureComponents':[4,5,6],'noScaleFitting':True,'finiteCoordinates':all(np.isfinite(a).all()for a in arrays),'combinedExtentsMm':size.tolist(),'screenAssembly':{'glassFrontZMm':4.34,'liveZMm':4.35,'depthDifferenceMm':.01,'activeAreaMm':[21.84,35.57],'coverInnerSurfaceMm':[22.84,36.57],'edgeSupportEachSideMm':.5,'specCornerRadiusMm':2.8,'coverPlacementStatus':'source-assembly-and-photo-estimated, tolerance0.5mm; not manufacturing fit'},'remainingGaps':m['limitations']};write(e/'amoled164-rebuild-checks.json',receipt);print(json.dumps(receipt,ensure_ascii=False))
if __name__=='__main__':main()
