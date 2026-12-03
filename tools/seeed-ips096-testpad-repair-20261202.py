#!/usr/bin/env python3
"""Replace own096 CAD reference circles with ownPCB/photo-supported oval lands and real mask windows."""
import argparse,pathlib,json,hashlib,copy,zipfile,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakeCylinder
from OCP.BRepAlgoAPI import BRepAlgoAPI_Fuse,BRepAlgoAPI_Cut
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.TopLoc import TopLoc_Location
from OCP.gp import gp_Pnt,gp_Ax2,gp_Dir,gp_Trsf

def require(v,n):
 if not v:raise ValueError(n)
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for n in ['before','source-assets','source-dir','registration','evidence']:p.add_argument('--'+n,type=pathlib.Path,required=True)
 a=p.parse_args();E=a.evidence;E.mkdir(parents=True,exist_ok=True);require(not(E/'freeze.json').exists(),'Frozen; create independent corrective');read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());write=lambda p,j:(p.parent.mkdir(parents=True,exist_ok=True),p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n'));B=a.before;old=read(B/'model.json');m=copy.deepcopy(old);plan=read(B/'model-plan.json');pid='seeed-xiao-ips-096';rel=pathlib.Path('web/platform/assets')/pid;D=E/'payload'/rel;D.mkdir(parents=True,exist_ok=True);raw=(B/'geometry.bin').read_bytes();reg=read(a.registration)
 require(fs(B/'model.json')=='64ed3170453977b8ff266a6f293c45e60e9d3832c6543f7b0620dfadc0fdc36d'and sha(raw)==old['artifacts']['geometry.bin'],'Exact RF stage before');require(fs(a.source_assets/'source.stp')==old['artifacts']['source.stp']=='63b50ed6999b1c30703467371548a2994077a7a58fecdee2cf707c8be3aaa495','OwnCAD');require(reg['beforeModelSha256']==fs(B/'model.json')and len(reg['lands'])==19 and reg['maximumFourEdgeResidualMm']<1e-7 and len(reg['actualMountingHoleChecks'])==4 and len(reg['actualPriorNativePadCentreChecks'])==9,'Independent own registration')
 archive=a.source_dir/'official-ips096-kicad.zip';pcb=a.source_dir/'host-native.kicad_pcb';q=read(a.source_dir/'official-ips096-kicad.zip.receipt.json');extract=read(a.source_dir/'host-native.kicad_pcb.extraction.json');require(fs(archive)==q['sha256']=='c1a660c1700df2ef2ce65d063a83dbcd40ca79752d91fcc7b2edd193fd56f5b0'and fs(pcb)==extract['sha256']==reg['sourcePCBsha256']=='5d10bf75e3f37016f693af46bf81805cb45d0c543558c814971a8c7264bff0a6','Actual own raw bodies');z=zipfile.ZipFile(archive);require(z.read(extract['archiveMember'])==pcb.read_bytes(),'Exact original member bytes')
 reader=STEPControl_Reader();require(reader.ReadFile(str(a.source_assets/'source.stp'))==1,'ReadCAD');reader.TransferRoots();shapes=[]
 for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  ex=TopExp_Explorer(reader.OneShape(),kind)if avoid is None else TopExp_Explorer(reader.OneShape(),kind,avoid)
  while ex.More():shapes.append(ex.Current());ex.Next()
 M=np.array(old['sourceTransform']['matrixRows']);tr=gp_Trsf();tr.SetValues(*M[:3].ravel().tolist())
 def placed(s):return BRepBuilderAPI_Transform(s,tr,True).Shape()
 def area(s):
  g=GProp_GProps();BRepGProp.SurfaceProperties_s(s,g);return g.Mass()
 def oval(x,y,w,h,z,d):
  radius=min(w,h)/2;horizontal=w>h;straight=abs(w-h);box=BRepPrimAPI_MakeBox(gp_Pnt(x-(straight/2 if horizontal else radius),y-(radius if horizontal else straight/2),z),straight if horizontal else w,h if horizontal else straight,d).Shape();parts=[box]
  for sign in [-1,1]:parts.append(BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x+sign*straight/2 if horizontal else x,y if horizontal else y+sign*straight/2,z),gp_Dir(0,0,1)),radius,d).Shape())
  shape=parts[0]
  for other in parts[1:]:op=BRepAlgoAPI_Fuse(shape,other);require(op.IsDone(),'Oval fuse');shape=op.Shape()
  require(BRepCheck_Analyzer(shape).IsValid(),'Oval valid');return shape
 def tess(ss):
  verts=[];faces=0
  for shape in ss:
   BRepMesh_IncrementalMesh(shape,.01,False,.24,True).Perform();ex=TopExp_Explorer(shape,TopAbs_FACE)
   while ex.More():
    f=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(f,loc)
    if tri:
     for ti in range(1,tri.NbTriangles()+1):
      ids=list(tri.Triangle(ti).Get())
      if f.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
      pts=[]
      for ni in ids:q=tri.Node(ni).Transformed(loc.Transformation());pts.append([q.X(),q.Y(),q.Z()])
      pts=np.array(pts);n=np.cross(pts[1]-pts[0],pts[2]-pts[0]);norm=np.linalg.norm(n)
      if norm>1e-12:
       for pt in pts:verts.append([*pt,*(n/norm)])
    faces+=1;ex.Next()
  return np.array(verts,dtype='<f4'),faces
 blob=bytearray(raw);sids=['official-cad','reference-1-jpg','reference-2-png','ips096-pcb-oval-testpads'];note='Own096 current official KiCad and sameSKU front/back photographs support19 nominal1.2x2mm oval exposed lands, replacing9 older STEP reference1.2mm circles and adding10 visible side testlands. Own board rigid -I+[108.9,99] independently agrees four outline edges/four actual mounting-hole cylinders/nine old pad centres; no147/EE placement. Actual maskclearance0; cut true oval windows only in ownhost masksource1676/1677, preserve unrelated native masks and all oldbinary bytes as historicalunusedprefix. Keep filled copper, no drilledhole/annulus/virtual header. Nativepreview .04mm foil and original seats retained; currentPCB nominalCu.035 differs.005mm, not measuredplating/finish or complete stack claim. Goldtone/roughness visualestimate, exact sourceversion/productionlot unknown. All AA/physicaldepth/2mmrearunknown and RF source unchanged. Pins empty/readonly/no routing/input/firmware added.'
 oldChanges=[];groups={};samples=[]
 for name,predicate in [('pcb-front-contact-pads-native',lambda l:int(l['reference'][2:])>=16),('pcb-back-contact-pads-native',lambda l:12<=int(l['reference'][2:])<=15),('pcb-side-contact-pads-kicad',lambda l:2<=int(l['reference'][2:])<=11)]:
  lands=[l for l in reg['lands']if predicate(l)];solids=[]
  for l in lands:
   x,y=l['mappedCenterXYMm'];w,h=l['mappedOvalSizeXYMm'];front=l['modelSide']=='front';bottom=1.755 if front else .205;top=bottom+.04;solids.append(oval(x,y,w,h,bottom,.04));targetZ=top if front else bottom;long=np.array([.8,0,0])if w>h else np.array([0,.8,0]);centre=np.array([x,y,targetZ]);samples.append({'reference':l['reference'],'group':name,'normal':l['normal'],'modelSourceXYMm':[x,y],'pointsMm':[centre.tolist(),(centre+long).tolist(),(centre-long).tolist()],'sourceNominalXYMm':[w,h],'nativePreviewZRangeMm':[bottom,top],'sourceRecord':l})
  v,faces=tess(solids);part=next((p for p in m['parts']if p['name']==name),None);previous=copy.deepcopy(part)
  fields={'name':name,'role':'pad','color':'#d4bd77','material':{'metalness':.2,'roughness':.65},'basis':'own096-manufacturer-PCB-nominal-oval-and-ownPhoto-visible-layout-nativeZpreview','sourceIds':sids,'sourceComponents':[],'replacesSourceComponents':previous['sourceComponents']if previous else[],'notes':note,'byteOffset':len(blob),'vertexCount':len(v),'boundsMm':[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]}
  if part is not None:oldChanges.append({'name':name,'before':previous});part.clear();part.update(fields)
  else:m['parts'].append(fields)
  pp=next((p for p in plan['parts']if p['name']==name),None);newPlan={k:copy.deepcopy(v)for k,v in fields.items()if k not in['byteOffset','vertexCount','boundsMm']};newPlan['geometry']={'shape':'own-KiCad-filled-oval-land','sourcePCBsha256':fs(pcb),'references':[l['reference']for l in lands],'foilThicknessMm':.04,'foilThicknessBasis':'retained-old-native-preview-not-actual-035nominal','nominalSourceXY':True,'sourceMaskClearanceMm':0}
  if pp is None:plan['parts'].append(newPlan)
  else:pp.clear();pp.update(newPlan)
  blob.extend(v.tobytes());groups[name]={'landReferences':[l['reference']for l in lands],'nativePreviewFaces':faces,'part':copy.deepcopy(fields)}
 packed=next(p for p in m['parts']if p['name']=='soldermask-191919');oldPacked=copy.deepcopy(packed);v=np.frombuffer(raw,dtype='<f4',count=packed['vertexCount']*6,offset=packed['byteOffset']).reshape(-1,3,6);zvals=v[:,:,2];host=((np.abs(zvals-.195)<2e-5).all(1)|(np.abs(zvals-1.805)<2e-5).all(1));retained=v[~host].copy();require(len(retained)>0 and int(host.sum())>0,'Native module/host masks separately attributed by distinct planes');require(packed['sourceComponents']==[1518,1519,1676,1677],'Exact source mask group');packed.update(sourceComponents=[1518,1519],byteOffset=len(blob),vertexCount=retained.size//6,boundsMm=[retained[:,:,:3].reshape(-1,3).min(0).tolist(),retained[:,:,:3].reshape(-1,3).max(0).tolist()]);blob.extend(retained.tobytes());pp=next(p for p in plan['parts']if p['name']==packed['name']);pp['components']=[1518,1519];maskRows=[];maskShapes=[]
 for idx,side in [(1676,'back'),(1677,'front')]:
  shape=placed(shapes[idx]);originalArea=area(shape);operations=[]
  for l in reg['lands']:
   if l['modelSide']!=side:continue
   x,y=l['mappedCenterXYMm'];w,h=l['mappedOvalSizeXYMm'];cutter=oval(x,y,w,h,-1,4);op=BRepAlgoAPI_Cut(shape,cutter);require(op.IsDone(),'Own oval mask cut');shape=op.Shape();require(BRepCheck_Analyzer(shape).IsValid(),'Mask source cut valid');operations.append(l['reference'])
  maskShapes.append(shape);maskRows.append({'sourceComponent':idx,'modelSide':side,'originalAreaMm2':originalArea,'afterAreaMm2':area(shape),'exactSourceXYWindows':operations,'sourceClearanceMm':0,'sourcePlaneZUnchanged':True})
 mv,mfaces=tess(maskShapes);newMask={'name':'host-soldermask-testpad-apertures','role':'pcb','color':oldPacked['color'],'basis':'own096-source-native-hostmask-cut-by-current-ownPCB-nominal-oval-windows','sourceIds':sids,'sourceComponents':[],'replacesSourceComponents':[1676,1677],'notes':note,'byteOffset':len(blob),'vertexCount':len(mv),'boundsMm':[mv[:,:3].min(0).tolist(),mv[:,:3].max(0).tolist()]};m['parts'].append(newMask);blob.extend(mv.tobytes());plan['parts'].append({**{k:copy.deepcopy(v)for k,v in newMask.items()if k not in['byteOffset','vertexCount','boundsMm']},'geometry':{'shape':'native-zero-thickness-mask-minus-ownPCB-ovals','sourceComponents':[1676,1677],'sourceMatrixRows':M.tolist(),'sourceMaskClearanceMm':0,'noMaskOpacityOrVisibilityException':True}})
 anchorChanges=[]
 for anchor in m['connectorAnchors']:
  if anchor['id']in['front-contact-pads','back-contact-pads']:anchorChanges.append(copy.deepcopy(anchor));anchor.update(sourceIds=sids,basis='own096-current-PCB-oval-XY-original-native-preview-Z-and-ownSKU-photo',notes=note)
 newAnchors=[]
 for aid,refs in [('jtag-test-pads',list(range(2,8))),('usb-test-pads',list(range(8,12)))]:
  points=[p['pointsMm'][0]for p in samples if int(p['reference'][2:])in refs];center=next(p for p in points if abs(p[1]-10.5)<1e-7);anchor={'id':aid,'type':'Solder-Pads','parentPart':'pcb-side-contact-pads-kicad','positionMm':center,'normal':[0,0,1],'tangent':[1,0,0],'mouthViewSamplesMm':points,'sourceIds':sids,'allowConnections':False,'basis':'own096-current-KiCad-19-oval-land-layout-and-ownSKU-photo','notes':note};require(aid not in{a['id']for a in m['connectorAnchors']},'No duplicated pad observation');m['connectorAnchors'].append(anchor);newAnchors.append(anchor)
 q=copy.deepcopy(q);q.update(id='ips096-kicad-archive',file='ips096-kicad-project.zip',kind='manufacturer-design-archive');extracted={'id':'ips096-pcb-oval-testpads','file':'ips096-native.kicad_pcb','url':q['url'],'status':'extracted','archiveSourceId':q['id'],'archiveMember':extract['archiveMember'],'sha256':fs(pcb),'bytes':pcb.stat().st_size,'kind':'manufacturer-PCB','notes':'Actual official own096 archive member; no independent HTTPfetch.19 oval footprints/zero maskclearance/photo-visible layout. Old STEP round-footprint conflict retained, exactlot/revision unknown.'}
 for seq in [m['provenance']['sources'],plan['sources']]:
  for r in [q,extracted]:require(r['id']not in{s['id']for s in seq},'Unique source ID');seq.append(copy.deepcopy(r))
 replacements=[v for r in oldChanges for v in r['before']['sourceComponents']]+[1676,1677]
 for obj in [m,plan]:obj['omittedComponents'].append({'sourceFile':'source.stp','components':replacements,'reason':'Reference round lands and host mask replaced by own currentPCB/photo-supported oval lands and real windows. Original bytes/source retained as unused historicalnegative; not a hide/camera workaround.'});obj['limitations'].append(note)
 (D/'ips096-kicad-project.zip').write_bytes(archive.read_bytes());(D/'ips096-native.kicad_pcb').write_bytes(pcb.read_bytes());(D/'geometry.bin').write_bytes(blob);write(D/'source-manifest.json',m['provenance']['sources']);write(D/'model-plan.json',plan)
 for name in ['geometry.bin','source-manifest.json','model-plan.json','ips096-kicad-project.zip','ips096-native.kicad_pcb']:m['artifacts'][name]=fs(D/name)
 write(D/'model.json',m);proof={'schemaVersion':1,'productId':pid,'beforeModelSha256':fs(B/'model.json'),'beforeGeometryBytes':len(raw),'beforeGeometrySha256':sha(raw),'ownPCBRegistration':reg,'sourceRegistrationCanonicalSha256':sha(json.dumps(reg,sort_keys=True,separators=(',',':')).encode()),'sourceLandSamples':samples,'groups':groups,'changedOldParts':oldChanges,'packedMaskBefore':oldPacked,'packedMaskAfter':packed,'moduleMaskOriginalTrianglesPreserved':len(retained),'moduleMaskOriginalTriangleBytesSha256':sha(retained.tobytes()),'replacedHostMaskTriangles':int(host.sum()),'maskCuts':maskRows,'maskPreviewFaces':mfaces,'newHostMaskPart':newMask,'changedOldAnchors':anchorChanges,'newAnchors':newAnchors,'oldOtherPartsPresentationRFInputExact':True,'oldBinaryPrefixExact':True,'sourceVersionConflictAndFoilDifferenceRetained':True,'limits':[note]};write(E/'source-registration.json',proof)
 files=[{'path':str(rel/n),'beforeSha256':fs(B/n),'afterSha256':fs(D/n)}for n in ['model.json','model-plan.json','geometry.bin','source-manifest.json']]+[{'path':str(rel/n),'beforeSha256':None,'afterSha256':fs(D/n),'operation':'add-raw-manufacturer-source'}for n in ['ips096-kicad-project.zip','ips096-native.kicad_pcb']];interfaces=[]
 for an in newAnchors:interfaces.append({'operation':'add-observation-interface','productId':pid,'fields':{'id':an['id'],'name':an['id'].replace('-',' ')+' (readonly observation)','type':an['type'],'external':True,'pins':[],'sourceIds':sids,'modelAnchorId':an['id'],'modelAnchorType':an['type'],'notes':note}})
 for an in anchorChanges:interfaces.append({'operation':'set-interface-fields','productId':pid,'interfaceId':an['id'],'expectedBeforeModelAnchorId':an['id'],'expectedBeforeFields':{'modelAnchorId':an['id'],'sourceIds':an['sourceIds'],'notes':an['notes']},'set':{'sourceIds':sids,'notes':note}})
 sourceApps=[{'operation':'require-existing-id-exact-url','id':sid,'url':next(s for s in old['provenance']['sources']if s['id']==sid)['url']}for sid in sids if sid!='ips096-pcb-oval-testpads']+[{'operation':'append-if-id-absent-require-existing-url-match','source':{'id':extracted['id'],'title':'Official own096 KiCad oval test-pad design (archive member)','url':q['url'],'checkedAt':q['fetchedAt'][:10],'notes':'Exact extracted ownPCB member bound to actual parentZIP; no independent fetch. OldSTEP round land conflict and nominal .035 vs oldpreview .04mm foil retained.'}}]
 write(E/'change-plan.json',{'schemaVersion':1,'productId':pid,'beforeCommit':'d6520bdd1869125380a1ff4928c9f73ba4c9e42e','beforePlanPath':'docs/platform/evidence/seeed-ips096-native-rf-socket-20261202/change-plan.json','beforePlanSha256':'16d5c07796c4ec6dfd7092135069ff8530369127bab97772c17a1ed860f274d5','files':files,'unchangedFiles':[{'path':str(rel/n),'sha256':h}for n,h in old['artifacts'].items()if n not in ['geometry.bin','source-manifest.json','model-plan.json']],'catalogChanges':interfaces,'catalogSourceAppends':sourceApps,'logicalCrosswalk':[{'portId':an['id'],'anchorId':an['id'],'sourceIds':sids,'notes':note}for an in m['connectorAnchors']if an['id']in['front-contact-pads','back-contact-pads','jtag-test-pads','usb-test-pads']],'limits':[note]});base=E/'baseline'/rel;base.mkdir(parents=True,exist_ok=True)
 for n in ['model.json','model-plan.json']:(base/n).write_bytes((B/n).read_bytes())
 print(json.dumps({'modelSha256':fs(D/'model.json'),'newGeometryBytes':len(blob)-len(raw),'parts':len(m['parts']),'anchors':len(m['connectorAnchors']),'ovalLands':len(samples),'sourceMaskWindows':sum(len(r['exactSourceXYWindows'])for r in maskRows),'moduleMaskTrianglesPreserved':len(retained)}))
if __name__=='__main__':main()
