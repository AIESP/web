#!/usr/bin/env python3
"""Replace only EE05 J1 box with the exact referenced native open-latch FPC24 part."""
import argparse,base64,copy,hashlib,importlib.util,json,pathlib
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_WIRE,TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
from OCP.BRepTools import BRepTools,BRepTools_WireExplorer
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--base-evidence',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();root=a.source_root.resolve();basee=a.base_evidence.resolve();e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();digest=lambda b:hashlib.sha256(b).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
t=read(e/'targets.json');pid=t['productId'];rel=pathlib.Path('web/platform/assets')/pid;baseplan=read(basee/'ee05-kit-io-change-plan.json');assert sha(basee/'ee05-kit-io-change-plan.json')==t['basePlanSha256'];baseHashes={f['path']:f['afterSha256']for f in baseplan['files']};origHashes={f['path']:f['sha256']for f in t['sourceRootCurrentOriginalFiles']};existing=read(e/'change-plan.json')if(e/'change-plan.json').exists()else{};afterHashes={f['path']:f['afterSha256']for f in existing.get('files',[])};assert any(all(sha(root/p)==h for p,h in state.items())for state in[origHashes,baseHashes]+([afterHashes]if afterHashes else[])),'Only explicit original/base-IO-after/final-after snapshots accepted; mixed rejected'
for f in t['unchangedRootFiles']+t['sourceTools']:assert sha(root/f['path'])==f['sha256']
b=e/'baseline'/rel;bp=basee/'payload'/rel
if not(bp/'model.json').exists():bp=b
for name in['model.json','model-plan.json','source-manifest.json']:
 assert sha(bp/name)==baseHashes[str(rel/name)];q=b/name;q.parent.mkdir(parents=True,exist_ok=True)
 if not q.exists():q.write_bytes((bp/name).read_bytes())
 assert sha(q)==baseHashes[str(rel/name)]
old=read(b/'model.json');m=copy.deepcopy(old);pl=read(b/'model-plan.json');sources=read(b/'source-manifest.json')
if(bp/'geometry.bin').exists():oldbin=(bp/'geometry.bin').read_bytes()
else:
 current=read(root/rel/'model.json');newbin=(root/rel/'geometry.bin').read_bytes();fix=read(e/'negative-fixture.json');pieces=[]
 for part in old['parts']:
  if part['name']=='component-j1':raw=base64.b64decode(fix['oldJ1BytesBase64'])
  else:
   q=next(p for p in current['parts']if p['name']==part['name']);raw=newbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24]
  pieces.append(raw)
 oldbin=b''.join(pieces)
assert digest(oldbin)==baseHashes[str(rel/'geometry.bin')]
# Use the canonical unplaced part and the exact KiCad library offset/scale/rotation.
spec=importlib.util.spec_from_file_location('ee05pcb',root/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);tree=pcb.parse((root/'web/platform/assets/seeed-xiao-epaper-ee05/source.kicad_pcb').read_text());fps=[]
for f in pcb.elems(tree,'footprint'):
 props={p[1]:p[2]for p in pcb.elems(f,'property')}
 if props.get('Reference')=='J1':fps.append((f,props))
assert len(fps)==1;fp,props=fps[0];assert props['MPN']=='FPC0.5K-DH-24WB';at=list(map(float,pcb.one(fp,'at')));assert abs(at[2]-90)<1e-9;models=pcb.elems(fp,'model');assert len(models)==1;ref=models[0];assert pathlib.PureWindowsPath(ref[1]).name=='FPC0.5K-DH-24PWB.stp';vec=lambda key:np.array(list(map(float,pcb.one(pcb.elems(ref,key)[0],'xyz'))));offset=vec('offset');scale=vec('scale');rotate=vec('rotate');assert np.allclose(offset,[-.18,-6.2,0])and np.allclose(scale,[1,1,1])and np.allclose(rotate,[0,0,0]);origin=pl['pcbDerivation']['sourceCoordinatesOriginMm'];boardM=np.array(next(p for p in pl['parts']if p['name']=='pcb-main').get('matrixRows',pl['matrixRows']));assert np.allclose(boardM[:3,:3],np.eye(3))and abs(boardM[2,3])<1e-9;padOrigin=np.array([origin[1]-at[1],origin[0]-at[0],.8])+boardM[:3,3];P=np.array(t['nativePlacementMatrixRows']);K=np.eye(4);K[:3,3]=padOrigin+offset;M=K @ np.linalg.inv(P);assert np.allclose(M[:3,:3],np.eye(3))and abs(np.linalg.det(M[:3,:3])-1)<1e-12
src=root/'web/platform/assets/seeed-reterminal-sticky/source.stp';r=STEPControl_Reader();assert r.ReadFile(str(src))==1;r.TransferRoots();shapes=[]
for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(r.OneShape(),kind)if avoid is None else TopExp_Explorer(r.OneShape(),kind,avoid)
 while ex.More():shapes.append(ex.Current());ex.Next()
s=shapes[t['sourceComponent']];bb=Bnd_Box();BRepBndLib.AddOptimal_s(s,bb,False,False);bounds=np.array(bb.Get()).reshape(2,3);assert np.allclose(bounds,t['nativeBoundsMm'],atol=1e-6);BRepMesh_IncrementalMesh(s,.02,False,.15,True).Perform();vertices=[];ex=TopExp_Explorer(s,TopAbs_FACE);fi=0;front=None;outer=[];recess=None
while ex.More():
 face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
 if fi==t['sourceFaceFrontBody']:
  box=Bnd_Box();BRepBndLib.AddOptimal_s(face,box,False,False);front=np.array(box.Get()).reshape(2,3);assert abs(front[0,1]-front[1,1])<1e-5;we=BRepTools_WireExplorer(BRepTools.OuterWire_s(face),face)
  while we.More():
   v=BRep_Tool.Pnt_s(we.CurrentVertex());outer.append([v.X(),v.Y(),v.Z()]);we.Next()
 if fi==73:
  box=Bnd_Box();BRepBndLib.AddOptimal_s(face,box,False,False);recess=np.array(box.Get()).reshape(2,3)
 if tri:
  for i in range(1,tri.NbTriangles()+1):
   ids=list(tri.Triangle(i).Get())
   if face.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
   points=[]
   for ix in ids:
    v=tri.Node(ix).Transformed(loc.Transformation());points.append((M @ np.array([v.X(),v.Y(),v.Z(),1]))[:3])
   pts=np.array(points);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);norm=np.linalg.norm(n)
   if norm<1e-12:continue
   n/=norm
   for pt in pts:vertices.append([*pt,*n])
 fi+=1;ex.Next()
arr=np.array(vertices,dtype='<f4');assert np.isfinite(arr).all();newpart=next(p for p in m['parts']if p['name']=='component-j1');oldpart=copy.deepcopy(newpart);rawOld=oldbin[oldpart['byteOffset']:oldpart['byteOffset']+oldpart['vertexCount']*24];blob=bytearray();preserved=[]
for p in m['parts']:
 before=next(x for x in old['parts']if x['name']==p['name']);raw=oldbin[before['byteOffset']:before['byteOffset']+before['vertexCount']*24];new=arr.tobytes()if p['name']=='component-j1'else raw;p['byteOffset']=len(blob);p['vertexCount']=len(new)//24
 if p['name']=='component-j1':p['boundsMm']=[arr[:,:3].min(0).tolist(),arr[:,:3].max(0).tolist()]
 blob.extend(new);preserved.append({'name':p['name'],'beforeSha256':digest(raw),'afterSha256':digest(new),'unchanged':p['name']!='component-j1'})
sids=['pcb-layout','fpc24-native-cad','ee05-fpc-connect-gif','ee05-front-webp'];note='Exact manufacturer-referenced FPC0.5K-DH-24PWB.stp geometry recovered as named FPC0_5K-DH-24PWB_1_1 component245 from officialStickyCAD. Use canonical unplaced geometry plus actualEE05PCB 3Dreference offset[-.18,-6.2,0],scale1,rotation0 and90deg footprint mapping; nootherStickyboard/housing copied. Native raised/openlatch posture retained, overall3.19984mm vs~2mm body, not flattened to closedphotoheight. This is an unplugged/open observation pose, not declared connectedpanel or simulated latch/firmwarestate. Native open-latch entry U-window is source-backed; closed-latchcontact/pin1/mating remains uncalibrated.'
for key in['packageGeometry','footprintValue']:newpart.pop(key,None)
newpart.update({'sourceFile':'../seeed-reterminal-sticky/source.stp','sourceComponents':[245],'color':'#d4d1bb','basis':'exact-referenced-native-part-and-manufacturer-PCB-3D-placement-open-latch','sourceIds':sids,'notes':note})
fpplan=next(p for p in pl['parts']if p['name']=='component-j1');fpplan.update({'geometry':{'shape':'same-part-native-CAD','sourceComponent':245,'sourceMatrixRows':M.tolist()},'basis':newpart['basis'],'sourceIds':sids,'notes':note});fpplan.pop('packageGeometry',None);fpplan.pop('matrixRows',None)
outer=np.array(outer);top=front[1,2];topXs=sorted(set(round(x[0],10)for x in outer if abs(x[2]-top)<1e-7));assert len(topXs)==4;left,right=topXs[1],topXs[-2];bottom=min(x[2]for x in outer if abs(x[0]-left)<1e-7 or abs(x[0]-right)<1e-7);opening=[left,right,bottom,top];assert abs(right-left-12.89)<1e-7 and abs(top-bottom-1.16)<1e-7;probeDepth=float((recess[0,1]-front[0,1])/2);assert abs(probeDepth-.12)<1e-7;center=np.array([(left+right)/2,front[0,1],(bottom+top)/2]);mouth=(M @ np.array([*center,1]))[:3].tolist();samples=[(M @ np.array([center[0]+x,center[1],center[2],1]))[:3].tolist()for x in[-6,-4,-2,0,2,4,6]];anchor=next(p for p in m['connectorAnchors']if p['id']=='j1');beforeanchor=copy.deepcopy(anchor);anchor.update({'positionMm':mouth,'normal':[0,-1,0],'tangent':[1,0,0],'mouthViewSamplesMm':samples,'sourceIds':sids,'basis':'native-concave-front-U-opening-centre-with-exact-PCB-3Dreference-transform','notes':note+' Sevenpoints sample the actual concavefrontU-opening centreline derivedfrom the BRepouterwire, not a fabricated9point mouth grid. OfficialsameSKU Connect.gif confirms cable approaches from boardbottom; source-latch posture remains open. Exact cable-entry lip/contact frame unverified.'})
cad=next(s for s in read(root/'web/platform/assets/seeed-reterminal-sticky/source-manifest.json')if s.get('file')=='source.stp');cad=copy.deepcopy(cad);cad['id']='fpc24-native-cad';cad['sharedAssetProductId']='seeed-reterminal-sticky';cad['notes']=note;gif=read(e/'connect-source-receipt.json');gif.pop('file',None);gif['kind']='official-same-SKU-assembly-motion'
for seq in[sources,pl['sources'],m['provenance']['sources']]:
 for s0 in[cad,gif]:assert s0['id']not in{s['id']for s in seq};seq.append(copy.deepcopy(s0))
for obj in[m,pl]:obj['limitations'].append(note)
dest=e/'payload'/rel;dest.mkdir(parents=True,exist_ok=True);(dest/'geometry.bin').write_bytes(blob);write(dest/'model-plan.json',pl);write(dest/'source-manifest.json',sources)
for name in['geometry.bin','model-plan.json','source-manifest.json']:m['artifacts'][name]=sha(dest/name)
write(dest/'model.json',m);write(e/'negative-fixture.json',{'beforeGeometrySha256':digest(oldbin),'beforeGeometryBytes':len(oldbin),'oldJ1BytesBase64':base64.b64encode(rawOld).decode(),'reason':'Preserve exactoriginal36vertex simplifiedJ1box; everyotherbase3031partbyte is retained, allowing strictoldbinary reconstruction without fulloldbin.'});write(e/'source-registration.json',{'schemaVersion':1,'productId':pid,'sourceCADSha256':sha(src),'sourceComponent':245,'sourceAssemblyPath':t['sourceAssemblyPath'],'nativeBoundsMm':bounds.tolist(),'nativePlacementMatrixRows':P.tolist(),'nativeCanonicalBoundsMm':(np.column_stack([bounds,np.ones(2)]) @ np.linalg.inv(P).T)[:,:3].tolist(),'PCBfootprintReference':'J1','PCBfootprintMPN':props['MPN'],'PCB3DreferenceBasename':pathlib.PureWindowsPath(ref[1]).name,'PCBsourceOffsetMm':offset.tolist(),'PCBsourceScale':scale.tolist(),'PCBsourceRotateDegrees':rotate.tolist(),'footprintAtMm':at,'sourcePCBOriginMm':origin,'existingSourceBoardMatrixRows':boardM.tolist(),'nativeToEE05MatrixRows':M.tolist(),'afterBoundsMm':newpart['boundsMm'],'nativeFrontFace10BoundsMm':front.tolist(),'beforeAnchor':beforeanchor,'afterAnchor':anchor,'nativeFrontOuterWireVerticesMm':outer.tolist(),'nativeFrontUOpeningXZMm':opening,'nativeRecessedFace73BoundsMm':recess.tolist(),'shortEntryProbeDepthMm':probeDepth,'sourceFrontUOpeningCentreMm':mouth,'actualOpeningSamplesMm':samples,'nativeOpenLatchHeightMm':float(bounds[1,2]-bounds[0,2]),'notCADFlattenedOrOtherProductBoardTransferred':True,'allOtherPartByteChecks':preserved,'limits':[note,'3Dlibrarypath identity is exact; assemblypose open vs sameSKUclosedphoto remains explicit. No fullboard/panel/FPCconnection or firmware certification.']})
files=[{'path':str(rel/name),'beforeSha256':baseHashes[str(rel/name)],'afterSha256':sha(dest/name)}for name in['model.json','model-plan.json','source-manifest.json','geometry.bin']];write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':t['dependsOnRepairCommit'],'basePlanSha256':t['basePlanSha256'],'centralOriginalFiles':t['sourceRootCurrentOriginalFiles'],'baseBeforeFiles':[{'path':p,'sha256':h}for p,h in baseHashes.items()],'files':files,'unchangedRootFiles':t['unchangedRootFiles'],'catalogChanges':[{'operation':'set-interface-fields','productId':pid,'interfaceId':'j1','fields':{'modelAnchorId':'j1','sourceIds':sids,'notes':anchor['notes']}}],'scope':'J1 exactreferencednativeopen-latch FPC24 body plus sourceopen-latch-U-opening observation;baseIOholes/otherparts/presentation unchanged','status':'native-open-latch-FPC24-entry-observation-candidate-reviewed','limits':[note]});print(json.dumps({'vertices':len(arr),'geometryBytes':len(blob),'mouth':mouth,'nativeHeightMm':float(bounds[1,2]-bounds[0,2])}))
