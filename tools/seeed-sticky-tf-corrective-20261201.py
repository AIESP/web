#!/usr/bin/env python3
"""Correct one Sticky TF anchor; preserve frozen payload and geometry.

Reads exact named manufacturer assembly and writes a separate reviewed plan.
No network, source-root writes, geometry reconstruction or catalog changes.
Requires numpy/cadquery-ocp7.8.1.1. Exact lip inset and insertion remain draft.
"""
import argparse,copy,hashlib,json,pathlib
import numpy as np
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--evidence',type=pathlib.Path,required=True);a=ap.parse_args();e=a.evidence;pid='seeed-reterminal-sticky';r=a.source_root/'web/platform/assets'/pid
read=lambda p:json.loads(p.read_text());sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
frozen=read(e/'change-plan.json');record=next(v for v in frozen['files'] if v['productId']==pid);expected=next(v['afterSha256'] for v in record['files'] if v['path'].endswith('/model.json'));assert sha(r/'model.json')==expected,'Requires adopted frozen after hash; do not silently accept other source models';m=read(r/'model.json');old=copy.deepcopy(m);plan=read(r/'model-plan.json');M=np.array(plan['matrixRows']);src=next(s for s in read(r/'source-manifest.json') if s.get('file')=='source.stp');assert sha(r/'source.stp')==src['sha256'];doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));reader=STEPCAFControl_Reader();reader.SetNameMode(True);reader.ReadFile(str(r/'source.stp'));reader.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found=[]
def walk(label,location,path):
 ref=TDF_Label();isref=st.GetReferredShape_s(label,ref);source=ref if isref else label;loc=location.Multiplied(st.GetLocation_s(label)) if isref else location;name=TDataStd_Name();value=name.Get().ToExtString() if source.FindAttribute(TDataStd_Name.GetID_s(),name) else '';path=path+[value]
 if value=='ST-TF-003J_1_1':found.append((st.GetShape_s(source).Moved(loc),path))
 children=TDF_LabelSequence();st.GetComponents_s(source,children)
 for i in range(1,children.Length()+1):walk(children.Value(i),loc,path)
for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
assert len(found)==1;shape,sourcepath=found[0];box=Bnd_Box();BRepBndLib.AddOptimal_s(shape,box,False,False);q=box.Get();native=[list(q[:3]),list(q[3:])];v=np.array([[x,y,z,1] for x in (q[0],q[3]) for y in (q[1],q[4]) for z in (q[2],q[5])]).dot(M.T);bounds=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()];p=[(bounds[0][0]+bounds[1][0])/2,bounds[0][1],(bounds[0][2]+bounds[1][2])/2];anchor=next(x for x in m['connectorAnchors'] if x['id']=='micro-sd');before=copy.deepcopy(anchor);carrier=next(x for x in m['parts'] if x['name']==anchor['parentPart']);assert 323 in carrier['sourceComponents'];anchor.update(positionMm=p,basis='manufacturer-XCAF-named-TF-body-extremum-on-original-carrier',notes='Named ST-TF-003J_1_1 body extremum, not the merged PCBA bounding center. Root outward-Y retained from native case slot. Exact lip inset/contact plane/pin1/insertion remain draft.');after=copy.deepcopy(anchor)
oldanchor=next(x for x in old['connectorAnchors'] if x['id']=='micro-sd');assert before==oldanchor
check=copy.deepcopy(m);next(x for x in check['connectorAnchors'] if x['id']=='micro-sd').update(before);assert check==old,'Only one anchor may change'
dest=e/'corrective-payload/web/platform/assets'/pid;write(dest/'model.json',m);write(e/'sticky-tf-corrective-plan.json',{'schemaVersion':1,'frozenBaseCommit':'e8d116c6','reason':'Merged PCBA bounds were accidentally used for micro-sd center. Correct to the independently named native TF component without moving any CAD.','files':[{'productId':pid,'files':[{'path':'web/platform/assets/'+pid+'/model.json','beforeSha256':sha(r/'model.json'),'afterSha256':sha(dest/'model.json')}],'status':'single-anchor-corrective-payload'}],'interfaceMappings':[],'geometryUnchangedSha256':sha(r/'geometry.bin'),'frozenPlanSha256':sha(e/'change-plan.json')});write(e/'sticky-tf-registration.json',{'schemaVersion':1,'productId':pid,'sourceId':src['id'],'sourceSha256':src['sha256'],'sourceAssemblyPath':sourcepath,'sourceComponent':323,'method':'XCAF reference placements; BRepBndLib.AddOptimal without tolerance inflation; unchanged retained rigid model-plan matrix','nativeBoundsMm':native,'matrixRows':M.tolist(),'assembledBoundsMm':bounds,'carrier':carrier['name'],'carrierBoundsMm':carrier['boundsMm'],'previousAnchor':before,'correctedAnchor':after,'deltaMm':(np.array(p)-before['positionMm']).tolist(),'geometryUnchangedSha256':sha(r/'geometry.bin'),'frozenModelAfterSha256':expected,'correctedModelSha256':sha(dest/'model.json'),'limits':'Connector body extremum locates a draft mouth center; no calibrated lip/contact plane, pin1, mating/firmware/hardware pass.'});print(json.dumps({'old':before['positionMm'],'new':p,'sourcePath':sourcepath}))
