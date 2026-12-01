#!/usr/bin/env python3
"""Recover Sticky's named open USB assembly that a solid-only preview omitted."""
import argparse,hashlib,json,pathlib,struct,math
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
import numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();pid='seeed-reterminal-sticky';r=a.source_root/'web/platform/assets'/pid;e=a.evidence
read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
m=read(r/'model.json');plan=read(r/'model-plan.json');M=np.array(plan['matrixRows']);src=next(s for s in read(r/'source-manifest.json') if s.get('file')=='source.stp');assert sha(r/'source.stp')==src['sha256'];doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetNameMode(True);reader.ReadFile(str(r/'source.stp'));reader.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found=[]
def walk(label,location,path):
 ref=TDF_Label();isref=st.GetReferredShape_s(label,ref);source=ref if isref else label;loc=location.Multiplied(st.GetLocation_s(label)) if isref else location;name=TDataStd_Name();value=name.Get().ToExtString() if source.FindAttribute(TDataStd_Name.GetID_s(),name) else '';path=path+[value]
 if value=='TYPE-C-31-M-14_1_1':found.append((st.GetShape_s(source).Moved(loc),path))
 children=TDF_LabelSequence();st.GetComponents_s(source,children)
 for i in range(1,children.Length()+1):walk(children.Value(i),loc,path)
for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
assert len(found)==1;shape,sourcepath=found[0];BRepMesh_IncrementalMesh(shape,.05,False,.2,False).Perform();ex=TopExp_Explorer(shape,TopAbs_FACE);values=[]
while ex.More():
 face=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
 if tri:
  vertices=[]
  for i in range(1,tri.NbNodes()+1):
   p=tri.Node(i).Transformed(loc.Transformation());vertices.append((M.dot(np.array([p.X(),p.Y(),p.Z(),1])))[:3])
  for i in range(1,tri.NbTriangles()+1):
   ids=list(tri.Triangle(i).Get());ids=ids[::-1] if face.Orientation()==TopAbs_REVERSED else ids;ps=np.array([vertices[j-1] for j in ids]);normal=np.cross(ps[1]-ps[0],ps[2]-ps[0]);length=np.linalg.norm(normal)
   if length>1e-10:
    normal/=length
    for p in ps:values.extend([*p,*normal])
 ex.Next()
assert values;v=np.array(values,dtype='<f4').reshape(-1,6);bounds=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()];data=(r/'geometry.bin').read_bytes();part={'name':'usb-c-native-open-assembly','role':'component','color':'#aeb7bb','sourceFile':'source.stp','sourceAssemblyPath':sourcepath,'sourceComponents':[],'byteOffset':len(data),'vertexCount':len(v),'boundsMm':bounds,'basis':'manufacturer-XCAF-named-open-assembly','sourceIds':[src['id']],'notes':'Complete TYPE-C-31-M-14_1_1 assembly recovered through XCAF reference placements, including open shell faces. Native rigid transform retained; no guessed solid connector added.'};m['parts'].append(part);data+=v.tobytes();m['artifacts']['geometry.bin']=hashlib.sha256(data).hexdigest();group=next(g for g in m['presentation']['inspectionGroups'] if 'pcb-main'in g['parts']);group['parts'].append(part['name']);p=[bounds[1][0],(bounds[0][1]+bounds[1][1])/2,(bounds[0][2]+bounds[1][2])/2];tf=next(x for x in m['parts'] if 323 in x.get('sourceComponents',[]));tb=tf['boundsMm'];anchors=[]
for id,typ,parent,pos,n,t in [('usb','USB-C',part['name'],p,[1,0,0],[0,1,0]),('micro-sd','microSD',tf['name'],[(tb[0][0]+tb[1][0])/2,tb[0][1],(tb[0][2]+tb[1][2])/2],[0,-1,0],[1,0,0])]:anchors.append({'id':id,'type':typ,'parentPart':parent,'positionMm':pos,'normal':n,'tangent':t,'sourceIds':[src['id']],'allowConnections':False,'basis':'manufacturer-native-connector-assembly-extremum','notes':'Native CAD connector body mouth extremum. Mechanical lip inset, pin1 and mating remain draft; position is attached to the original board group.'})
m['connectorAnchors']=anchors;glass=next(x for x in m['parts'] if x['name']=='front-glass');oldz=m['presentation']['screen']['positionMm'][2];newz=glass['boundsMm'][1][2]+.02;m['presentation']['screen']['positionMm'][2]=newz;m['presentation']['screen']['notes']='Estimated active XY extent retained; actual framebuffer pane seated 0.02mm ahead of retained CAD glass front. Previous 0.150523mm gap is corrected; no optical-layer or XY manufacturing-tolerance claim.';dest=e/'payload/web/platform/assets'/pid;write(dest/'model.json',m);(dest/'geometry.bin').write_bytes(data);cp=read(e/'change-plan.json');cp['files']=[v for v in cp['files'] if v['productId']!=pid]+[{'productId':pid,'files':[{'path':'web/platform/assets/'+pid+'/'+f,'beforeSha256':sha(r/f),'afterSha256':sha(dest/f)} for f in ['model.json','geometry.bin']],'status':'draft-payload-no-publish'}];cp['interfaceMappings']=[v for v in cp['interfaceMappings'] if v['productId']!=pid]+[{'productId':pid,'portId':x['id'],'modelAnchorId':x['id'],'sourceIds':x['sourceIds'],'notes':'Source-native USB and TF assemblies.'} for x in anchors];write(e/'change-plan.json',cp);inventory=read(e/'inventory.json');row=next(x for x in inventory['items'] if x['id']==pid);row.update(modelAnchors=anchors,physicalPorts=[{'physicalId':x['id'],'type':x['type'],'anchorId':x['id'],'status':'CAD-position-draft-lip-depth'} for x in anchors],queueStatus='payload-generated-mechanical-draft');row['screenFit'].update(screen=m['presentation']['screen'],status='repaired-glass-depth-browser-pending');write(e/'inventory.json',inventory);write(e/'sticky-usb-recovery.json',{'sourceId':src['id'],'sourceSha256':src['sha256'],'sourceAssemblyPath':sourcepath,'boundsMm':bounds,'vertexCount':len(v),'deflectionMm':.05,'angleRadians':.2,'transformation':M.tolist(),'screenOldZMm':oldz,'screenNewZMm':newz,'glassFrontZMm':glass['boundsMm'][1][2],'modelSha256':sha(dest/'model.json'),'geometrySha256':sha(dest/'geometry.bin'),'mechanical':'draft-mating-unverified'});print('Recovered named Sticky USB assembly:',len(v),'vertices')
