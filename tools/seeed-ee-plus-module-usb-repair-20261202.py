#!/usr/bin/env python3
"""SourcePCB modulebody and sameMPN nativeUSB; mountingheight remains an estimate."""
import argparse,pathlib,json,hashlib,copy,base64,importlib.util,math
import numpy as np
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool,BRep_Builder
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.gp import gp_Pnt,gp_Vec
from OCP.TopoDS import TopoDS_Compound
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--base-evidence',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);ap.add_argument('--native-cad',type=pathlib.Path,required=True);ap.add_argument('--module-pcb',type=pathlib.Path,required=True);ap.add_argument('--native-cache',type=pathlib.Path);a=ap.parse_args();root=a.source_root.resolve();base=a.base_evidence.resolve();e=a.evidence.resolve();read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();digest=lambda b:hashlib.sha256(b).hexdigest();write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));t=read(e/'targets.json');pid=t['productId'];rel=pathlib.Path('web/platform/assets')/pid;bp=read(base/'change-plan.json');assert sha(base/'change-plan.json')==t['basePlanSha256'];baseHashes={f['path']:f['afterSha256']for f in bp['files']};origHashes={f['path']:f['sha256']for f in t['sourceRootCurrentOriginalFiles']};existing=read(e/'change-plan.json')if(e/'change-plan.json').exists()else{};afterHashes={f['path']:f['afterSha256']for f in existing.get('files',[])};svgRel=str(rel/'unknown-module.svg');assert any(all((sha(root/p)if(root/p).exists()else None)==h for p,h in state.items())for state in[{**origHashes,svgRel:None},{**baseHashes,svgRel:None}]+([afterHashes]if afterHashes else[])),'Only explicit original/base908-after/final-after snapshots; mixed rejected';assert sha(a.native_cad)==t['nativeCADsha256'];assert sha(a.module_pcb)==t['modulePCBsha256']
for f in t['unchangedRootFiles']+t['sourceTools']:assert sha(root/f['path'])==f['sha256']
b=e/'baseline'/rel;src=base/'payload'/rel
if not(src/'model.json').exists():src=b
for name0 in['model.json','model-plan.json','source-manifest.json']:
 assert sha(src/name0)==baseHashes[str(rel/name0)];(b).mkdir(parents=True,exist_ok=True)
 if not(b/name0).exists():(b/name0).write_bytes((src/name0).read_bytes())
 assert sha(b/name0)==baseHashes[str(rel/name0)]
old=read(b/'model.json');m=copy.deepcopy(old);plan=read(b/'model-plan.json');sources=read(b/'source-manifest.json');usbName='xiao-usb-mouth-estimate';moduleId='xiao-module-pcb-unknown';oldDerived=next(p for p in old['derivedParts']if p['id']==moduleId)
if(src/'geometry.bin').exists():oldbin=(src/'geometry.bin').read_bytes()
else:
 current=read(root/rel/'model.json');newbin=(root/rel/'geometry.bin').read_bytes();fix=read(e/'negative-fixture.json');restored=bytearray(fix['beforeGeometryBytes'])
 for p in old['parts']:
  q=next(q for q in current['parts']if q['name']==p['name']);raw=base64.b64decode(fix['oldUSBbytesBase64'])if p['name']==usbName else newbin[q['byteOffset']:q['byteOffset']+q['vertexCount']*24];restored[p['byteOffset']:p['byteOffset']+len(raw)]=raw
 for gap in fix.get('unusedBeforeByteRanges',[]):
  raw=base64.b64decode(gap['bytesBase64']);assert digest(raw)==gap['sha256'];restored[gap['offset']:gap['offset']+len(raw)]=raw
 oldbin=bytes(restored)
assert digest(oldbin)==baseHashes[str(rel/'geometry.bin')]
spec=importlib.util.spec_from_file_location('p',root/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(spec);spec.loader.exec_module(pcb);moduleTree=pcb.parse(a.module_pcb.read_text());hostTree=pcb.parse((root/t['hostPCBPath']).read_text());props=lambda f:{x[1]:x[2]for x in pcb.elems(f,'property')};find=lambda tree,ref:next(f for f in pcb.elems(tree,'footprint')if props(f).get('Reference')==ref);modFp=find(moduleTree,'U2');hostFp=find(hostTree,'U3');usbFp=find(moduleTree,'USB0');assert props(usbFp)['Value']=='UBF31-0171';assert 'XIAO-ESP32-S3-Plus-SMD'in hostFp[1];thickness=float(pcb.one(pcb.elems(moduleTree,'general')[0],'thickness')[0]);assert thickness==1.6
R=lambda angle:np.array([[math.cos(math.radians(angle)),math.sin(math.radians(angle))],[-math.sin(math.radians(angle)),math.cos(math.radians(angle))]]);at=lambda f:list(map(float,pcb.one(f,'at')));modAt=at(modFp);hostAt=at(hostFp);usbAt=at(usbFp);Rm=R(modAt[2]);Rh=R(hostAt[2]);Ru=R(usbAt[2]);origin=np.array(plan['pcbDerivation']['sourceCoordinatesOriginMm']);S=np.array([[0,-1],[-1,0]]);shift=np.array([origin[1],origin[0]]);B=S @ Rh @ Rm.T;boardM=np.array(next(p for p in plan['parts']if p['name']=='pcb-main').get('matrixRows',plan['matrixRows']));assert np.allclose(boardM[:3,:3],np.eye(3))and abs(boardM[2,3])<1e-9;translation=shift+S @ np.array(hostAt[:2])-B @ np.array(modAt[:2])+boardM[:2,3];view=lambda v:B @ np.array(v)+translation;nativeR=B @ Ru @ np.diag([1,-1]);assert abs(np.linalg.det(nativeR)-1)<1e-9;moduleBottom=oldDerived['geometry']['centerMm'][2]-oldDerived['geometry']['sizeMm'][2]/2;moduleTop=moduleBottom+thickness;M=np.eye(4);M[:2,:2]=nativeR;M[:2,3]=view(usbAt[:2]);M[2,3]=moduleTop
# Exact source group J14, retaining nested shell faces and all sourceplacements.
def mesh(shape,matrix):
 BRepMesh_IncrementalMesh(shape,.015,False,.15,True).Perform();vs=[];ex=TopExp_Explorer(shape,TopAbs_FACE)
 while ex.More():
  f=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(f,loc)
  if tri:
   for i in range(1,tri.NbTriangles()+1):
    ids=list(tri.Triangle(i).Get())
    if f.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
    points=[]
    for ix in ids:v=tri.Node(ix).Transformed(loc.Transformation());points.append((matrix @ np.array([v.X(),v.Y(),v.Z(),1]))[:3])
    points=np.array(points);n=np.cross(points[1]-points[0],points[2]-points[0]);size=np.linalg.norm(n)
    if size>1e-12:
     for v in points:vs.append([*v,*(n/size)])
  ex.Next()
 return np.array(vs,dtype='<f4')
if a.native_cache:
 assert sha(a.native_cache)==t['nativeCanonicalCacheSha256'];native=np.load(a.native_cache);assert native.shape==(74694,6)and np.isfinite(native).all()
else:
 doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetNameMode(True);assert reader.ReadFile(str(a.native_cad))==1;assert reader.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found=[]
 def name(label):
  n=TDataStd_Name();return n.Get().ToExtString()if label.FindAttribute(TDataStd_Name.GetID_s(),n)else''
 def walk(l):
  ref=TDF_Label();isref=st.GetReferredShape_s(l,ref);source=ref if isref else l
  if name(l)=='J14':assert name(source)=='USB2_0_TYPE_C';found.append(st.GetShape_s(source));return
  seq=TDF_LabelSequence();st.GetComponents_s(source,seq)
  for i in range(1,seq.Length()+1):walk(seq.Value(i))
 for i in range(1,roots.Length()+1):walk(roots.Value(i))
 assert len(found)==1;native=mesh(found[0],np.eye(4))
usb=np.column_stack([(np.column_stack([native[:,:3],np.ones(len(native))]) @ M.T)[:,:3],native[:,3:] @ M[:3,:3].T]).astype('<f4')
# Enumerate all sourceEdge.Cuts loops; selectlargestarea outer, preserveboth internal slots.
curves=[]
for q in moduleTree[1:]:
 if isinstance(q,list)and q and q[0]in['gr_line','gr_arc']and pcb.one(q,'layer')==['Edge.Cuts']:curves.append(pcb.arc_points(q,.005)if q[0]=='gr_arc'else[pcb.xy(q,'start'),pcb.xy(q,'end')])
loops=[];gaps=[]
while curves:
 chain=list(curves.pop(0))
 while np.linalg.norm(chain[-1]-chain[0])>.005:
  gap,ix,side=min((np.linalg.norm(chain[-1]-v[side]),i,side)for i,v in enumerate(curves)for side in[0,-1]);assert gap<=.005;next0=list(curves.pop(ix));next0=next0 if side==0 else next0[::-1];gaps.append(float(gap));chain.extend(next0)
 gaps.append(float(np.linalg.norm(chain[-1]-chain[0])));loops.append(np.array(chain[:-1]))
area=lambda ring:float(np.sum(ring[:,0]*np.roll(ring[:,1],-1)-ring[:,1]*np.roll(ring[:,0],-1))/2);loops.sort(key=lambda q:abs(area(q)),reverse=True);assert len(loops)==3;nativeOuter=loops[0];assert np.allclose(nativeOuter.max(0)-nativeOuter.min(0),[17.78,21.135],atol=.005)
def polygon(ring,z):
 w=BRepBuilderAPI_MakePolygon()
 for v in ring:w.Add(gp_Pnt(float(v[0]),float(v[1]),z))
 w.Close();return w.Wire()
def prism(ring,z,depth):
 if area(ring)<0:ring=ring[::-1]
 return BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(polygon(ring,z)).Face(),gp_Vec(0,0,depth)).Shape()
body=prism(np.array([view(v)for v in nativeOuter]),moduleBottom,thickness);cutters=TopoDS_Compound();builder=BRep_Builder();builder.MakeCompound(cutters);cuts=[]
for i,ring in enumerate(loops[1:]):builder.Add(cutters,prism(np.array([view(v)for v in ring]),moduleBottom-.1,thickness+.2));cuts.append({'type':'internalEdgeCutsSlot','index':i,'sourceRingMm':ring.tolist()})
for f in pcb.elems(moduleTree,'footprint'):
 fa=at(f);Rf=R(fa[2]if len(fa)>2 else 0)
 for pad in pcb.elems(f,'pad'):
  drill=pcb.one(pad,'drill')
  if not drill:continue
  pa=list(map(float,pcb.one(pad,'at')));center=np.array(fa[:2])+Rf @ np.array(pa[:2]);angle=pa[2]if len(pa)>2 else(fa[2]if len(fa)>2 else 0);Rpad=R(angle)
  if drill[0]=='oval':
   width,height=map(float,drill[1:]);radius=min(width,height)/2;half=(max(width,height)-min(width,height))/2;points=[]
   for c,angles in[(half,np.linspace(-math.pi/2,math.pi/2,25)),(-half,np.linspace(math.pi/2,math.pi*1.5,25))]:
    for ang in angles:points.append([c+radius*math.cos(ang),radius*math.sin(ang)])
   points=np.array(points)
   if height>width:points=points[:,::-1]
  else:
   radius=float(drill[0])/2;points=np.array([[radius*math.cos(ang),radius*math.sin(ang)]for ang in np.linspace(0,2*math.pi,48,endpoint=False)])
  ring=np.array([view(center+Rpad @ v)for v in points]);builder.Add(cutters,prism(ring,moduleBottom-.1,thickness+.2));cuts.append({'reference':props(f).get('Reference'),'padId':pad[1],'drill':drill,'sourceCenterMm':center.tolist(),'modelCenterXYMm':view(center).tolist(),'sourceDrillRotationDegrees':angle})
assert len(cuts)==45;cut=BRepAlgoAPI_Cut(body,cutters);cut.Build();assert cut.IsDone();board=mesh(cut.Shape(),np.eye(4));assert len(board)>0;note='OfficialXIAOESP32S3PlusV1.1 PCB outline,2internalEdge.Cuts slots,43drills(including4ovalUSBmountslotsand23edgecastellations),1.6mmthickness replace the old1.0mmrectangular UNKNOWNboard. Only actualboardgeometry nowknown; internalcomponents/copper/photoappearance remainUNKNOWN. Modulebottom1.0mm retained asprior hostmountingestimate(.2mmabovehostPCB); no calibratedsolder/stackheight claimed. UBF31-0171 matchesSeeedUSB0andBeaglepublicBOMJ14; onlytheexactJ14nativeassembly istransferred, notBeagleboardgeometry. PCBfootprintframe mapsrealUSBsourceorientation; nativeportgeometry/contacts retained, mountingZuncertainty remains.';sids=['pcb-layout','xiao-plus-native-pcb','ubf31-native-cad','ubf31-reference-bom',t['hostFrontPhotoSourceId']];blob=bytearray();preserved=[];oldUSB=None
for p in m['parts']:
 before=next(q for q in old['parts']if q['name']==p['name']);raw=oldbin[before['byteOffset']:before['byteOffset']+before['vertexCount']*24]
 if p['name']==usbName:oldUSB=raw;data=usb.tobytes();p.update({'basis':'same-MPN-primary-board-CAD-and-officialPlusPCB-frame-mountZ-estimated','sourceIds':sids,'sourceAssemblyPath':['BEAGLEPLAYV10_A2_20221219','COMPONENTS','J14:USB2_0_TYPE_C'],'sourceComponents':[],'notes':note});p.pop('sourceFile',None)
 else:data=raw
 p['byteOffset']=len(blob);p['vertexCount']=len(data)//24
 if p['name']==usbName:p['boundsMm']=[usb[:,:3].min(0).tolist(),usb[:,:3].max(0).tolist()]
 blob.extend(data);preserved.append({'name':p['name'],'beforeSha256':digest(raw),'afterSha256':digest(data),'unchanged':p['name']!=usbName})
part={'name':moduleId,'role':'pcb','color':oldDerived['color'],'basis':'officialPlusPCB-all-outline-loops-and-drills-thickness-mountbottom-estimated','sourceIds':sids,'notes':note,'byteOffset':len(blob),'vertexCount':len(board),'boundsMm':[board[:,:3].min(0).tolist(),board[:,:3].max(0).tolist()]};m['parts'].append(part);blob.extend(board.tobytes());m['derivedParts']=[p for p in m['derivedParts']if p['id']!=moduleId]
center=(board[:,:3].min(0)+board[:,:3].max(0))/2
labels=[{'id':moduleId+'-unknown-'+side,'kind':'label','texture':'unknown-module.svg','sourceIds':sids,'basis':'explicit-internal-unknown-not-product-silkscreen','notes':'PlatformUNKNOWNannotation,notmanufacturerprinting;7fixed5x7glyphs generatedaslocalSVG; actual14x3.5mmplane continuouslysupportedbyknownPCB.','geometry':{'sizeMm':[14,3.5],'centerMm':[float(center[0]),float(center[1]),moduleTop+.015 if side=='front'else moduleBottom-.015],'rotation':[0,0,0]if side=='front'else[0,math.pi,0]}}for side in['front','back']];m['derivedParts'].extend(labels)
usbplan=next(p for p in plan['parts']if p['name']==usbName);usbplan.update({'geometry':{'shape':'same-MPN-native-assembly','sourceMatrixRows':M.tolist()},'basis':next(p for p in m['parts']if p['name']==usbName)['basis'],'sourceIds':sids,'notes':note});usbplan.pop('matrixRows',None);plan['parts'].append({k:v for k,v in part.items()if k not in['byteOffset','vertexCount','boundsMm']});plan['parts'][-1]['geometry']={'shape':'officialPCB-mesh','sourceThicknessMm':thickness,'sourceToModelXYRows':B.tolist(),'sourceToModelXYTranslationMm':translation.tolist(),'moduleBottomMmEstimate':moduleBottom};plan['derivedParts']=copy.deepcopy(m['derivedParts'])
frontX=t['sourceFrontPlaneXmm'];sourceCenter=np.array([frontX,0,1.600200026211893]);mouth=(M @ np.r_[sourceCenter,1])[:3].tolist();sourceSamples=[sourceCenter+np.array(v)for v in[[0,0,0],[0,-4.2,0],[0,4.2,0],[0,0,-1.35],[0,0,1.35]]];samples=[(M @ np.r_[v,1])[:3].tolist()for v in sourceSamples];lipSource=[sourceCenter+np.array(v)for v in[[0,-4.395,0],[0,4.395,0],[0,0,-1.53],[0,0,1.53]]];lip=[(M @ np.r_[v,1])[:3].tolist()for v in lipSource];anchor=next(p for p in m['connectorAnchors']if p['id']=='usb');beforeAnchor=copy.deepcopy(anchor);normal=(M[:3,:3] @ np.array([-1,0,0])).tolist();anchor.update(positionMm=mouth,normal=normal,tangent=(M[:3,:3] @ np.array([0,1,0])).tolist(),mouthViewSamplesMm=samples,sourceIds=sids,basis='actual-native-front-lip-inner-boundary-and-officialPCB-frame-mountZ-estimate',notes=note+' Fiveactualsource-apertureinterior probes derivedfromface300innercapsule8.64x2.91mm; .1mmentryprobe isgeometrydiagnostic,notcameraepsilon or certifiedmating. MouthonoriginalstableUSBcarrier; retainedpartname estimate iscompatibilityID, notcurrentCADbasis.')
sourceEntries=[read(e/n)for n in['official-plus-kicad.zip.receipt.json','beagleplay-native.stp.receipt.json','beagleplay-bom.csv.receipt.json']];sourceEntries[0]['id']='xiao-plus-native-pcb';sourceEntries[0]['extractedPCBsha256']=t['modulePCBsha256'];sourceEntries[0]['extractedPCBpath']='202004052_XIAO ESP32S3 Plus V1.1_SCH&PCB_260115/XIAO ESP32S3 Plus_V1.1_250724.kicad_pcb'
for q in sourceEntries[1:]:q.update({'license':'CC-BY-4.0','licenseUrl':'https://github.com/beagleboard/beagleplay/blob/7a59a98ae27dc4fd9e2bd8975ff90cdb44a366ea/LICENSE','attribution':'Copyright2023SeeedTechnologyCoLtdandBeagleBoardorgFoundation;J14nativecomponentonly; transformationandmeshderivedbythiscandidate'})
for seq in[sources,m['provenance']['sources'],plan['sources']]:
 for q in sourceEntries:assert q['id']not in{x['id']for x in seq};seq.append(copy.deepcopy(q))
for q in[m,plan]:q['limitations'].append(note)
dest=e/'payload'/rel;dest.mkdir(parents=True,exist_ok=True)
glyphs={'U':['10001','10001','10001','10001','10001','10001','01110'],'N':['10001','11001','11001','10101','10011','10011','10001'],'K':['10001','10010','10100','11000','10100','10010','10001'],'O':['01110','10001','10001','10001','10001','10001','01110'],'W':['10001','10001','10001','10101','10101','11011','10001']};rects=[]
for ix,c in enumerate('UNKNOWN'):
 for y,line in enumerate(glyphs[c]):
  for x,value in enumerate(line):
   if value=='1':rects.append(f'<path d="M{2+ix*6+x} {2+y}h1v1h-1z"/>')
svg='<svg xmlns="http://www.w3.org/2000/svg" width="450" height="110" viewBox="0 0 45 11"><title>Platform annotation: UNKNOWN components</title><g fill="#e3e8db">'+''.join(rects)+'</g></svg>\n';(dest/'unknown-module.svg').write_text(svg);(e/'generated-unknown-module.svg').write_text(svg)
(dest/'geometry.bin').write_bytes(blob);write(dest/'model-plan.json',plan);write(dest/'source-manifest.json',sources)
for n in['geometry.bin','model-plan.json','source-manifest.json','unknown-module.svg']:m['artifacts'][n]=sha(dest/n)
write(dest/'model.json',m);unused=[];cursor=0
for p in sorted(old['parts'],key=lambda p:p['byteOffset']):
 if p['byteOffset']>cursor:raw=oldbin[cursor:p['byteOffset']];unused.append({'offset':cursor,'bytes':len(raw),'sha256':digest(raw),'bytesBase64':base64.b64encode(raw).decode()})
 cursor=max(cursor,p['byteOffset']+p['vertexCount']*24)
if cursor<len(oldbin):raw=oldbin[cursor:];unused.append({'offset':cursor,'bytes':len(raw),'sha256':digest(raw),'bytesBase64':base64.b64encode(raw).decode()})
write(e/'negative-fixture.json',{'beforeGeometryBytes':len(oldbin),'unusedBeforeByteRanges':unused,'oldUSBbytesBase64':base64.b64encode(oldUSB).decode(),'beforeGeometrySha256':digest(oldbin),'oldDerivedModule':oldDerived,'reason':'ExactoldestimatedUSBframe+rectangular1mmplaceholder retained; allotherbeforepartbytes reconstructedfromafter, nofulloldbinary.'});registration={'schemaVersion':1,'productId':pid,'regressionKind':t['regressionKind'],'existingSourceBoardMatrixRows':boardM.tolist(),'canonicalFloat32BeforeTargetTransform':True,'nativeCanonicalCacheSha256':t['nativeCanonicalCacheSha256'],'beforeAnchor':beforeAnchor,'afterAnchor':anchor,'nativeToModelMatrixRows':M.tolist(),'sourcePCBToModelXYRows':B.tolist(),'sourcePCBToModelXYTranslationMm':translation.tolist(),'sourceModuleFootprintAt':modAt,'hostModuleFootprintAt':hostAt,'sourceUSB0footprintAt':usbAt,'nativePCBouterMm':nativeOuter.tolist(),'internalSlotCount':2,'drillCount':43,'sourceMaxEdgeJoinGapMm':max(gaps),'moduleThicknessBeforeMm':oldDerived['geometry']['sizeMm'][2],'moduleThicknessAfterMm':thickness,'moduleBottomMmEstimate':moduleBottom,'moduleFrontMm':moduleTop,'sourceUSBPCBfrontReferenceMm':0,'sourceActualApertureInnerMm':[8.64,2.91],'actualMouthSamplesMm':samples,'actualFrontWallSamplesMm':lip,'shortEntryProbeDepthMm':.1,'sourceCADsha256':t['nativeCADsha256'],'sourceModulePCBsha256':t['modulePCBsha256'],'allOtherPartByteChecks':preserved,'boardBoundsMm':part['boundsMm'],'drillAndSlotSources':cuts,'limits':[note]};write(e/'source-registration.json',registration);files=[{'path':str(rel/n),'beforeSha256':baseHashes.get(str(rel/n)),'afterSha256':sha(dest/n)}for n in['model.json','model-plan.json','source-manifest.json','geometry.bin','unknown-module.svg']];write(e/'change-plan.json',{'schemaVersion':1,'productId':pid,'dependsOnRepairCommit':t['dependsOnRepairCommit'],'basePlanSha256':t['basePlanSha256'],'centralOriginalFiles':t['sourceRootCurrentOriginalFiles']+[{'path':svgRel,'sha256':None}],'baseBeforeFiles':[{'path':p,'sha256':h}for p,h in {**baseHashes,svgRel:None}.items()],'files':files,'unchangedRootFiles':t['unchangedRootFiles'],'catalogChanges':[{'operation':'set-interface-fields','productId':pid,'interfaceId':'usb','fields':{'modelAnchorId':'usb','sourceIds':sids,'notes':anchor['notes']}}],'status':'source-PCB-and-sameMPN-nativeUSB-mountheight-estimated','scope':'OfficialPlusPCBmodulebodyoutline/drills/thickness and sameMPN nativeUSB; hostmountingbottomestimate and unknowncomponents retained','limits':[note]});print(json.dumps({'USBvertices':len(usb),'PCBvertices':len(board),'geometryBytes':len(blob),'mouth':mouth,'anchorDeltaMm':(np.array(mouth)-beforeAnchor['positionMm']).tolist(),'moduleThicknessMm':thickness,'mountingBottomEstimateMm':moduleBottom,'sourceCADReadDirectly':not bool(a.native_cache),'canonicalCacheUsed':bool(a.native_cache)}))
