#!/usr/bin/env python3
"""Read-only source identity and Indicator detailed-CAD candidate audit; do not infer absent internals."""
import argparse,pathlib,json,hashlib
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_FACE
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
ap=argparse.ArgumentParser();ap.add_argument('--indicator-step',type=pathlib.Path,required=True);ap.add_argument('--pcb',type=pathlib.Path,required=True);ap.add_argument('--photo',type=pathlib.Path,required=True);ap.add_argument('--drawing',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();expected={'indicator_step':'541b98caac9b29c13bc67503b27b3ef198089ec69a329db2aed611c547aaf3d3','pcb':'1ea915b12750cae80c7247e47ec8a8c84c1bdc213dc722ee7d53dacb6be38cc3','photo':'fd9272ec1915e812131a53057e69c2ad18f0243a2224640ce650bffe3e22eca5','drawing':'7579d3d1475162539f232c6382067eeeb32f8dc196f6058843e4804376998334'}
for key,digest in expected.items():assert sha(getattr(a,key))==digest,key
doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));r=STEPCAFControl_Reader();r.SetNameMode(True);assert r.ReadFile(str(a.indicator_step))==1;assert r.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);candidates=[];leaves=[]
def name(l):
 n=TDataStd_Name();return n.Get().ToExtString()if l.FindAttribute(TDataStd_Name.GetID_s(),n)else''
def walk(l,loc,path):
 ref=TDF_Label();isref=st.GetReferredShape_s(l,ref);src=ref if isref else l;loc=loc.Multiplied(st.GetLocation_s(l))if isref else loc;path=path+[name(src)];children=TDF_LabelSequence();st.GetComponents_s(src,children)
 if children.Length():
  for i in range(1,children.Length()+1):walk(children.Value(i),loc,path)
  return
 leaves.append(path);shape=st.GetShape_s(src).Moved(loc);ex=TopExp_Explorer(shape,TopAbs_SOLID);index=0
 while ex.More():
  so=TopoDS.Solid_s(ex.Current());b=Bnd_Box();BRepBndLib.AddOptimal_s(so,b,False,False);v=b.Get();dims=[v[i+3]-v[i]for i in range(3)];sd=sorted(dims)
  if 19<sd[2]<26 and 2.5<sd[1]<7 and .3<sd[0]<4:
   faces=0;f=TopExp_Explorer(so,TopAbs_FACE)
   while f.More():faces+=1;f.Next()
   candidates.append({'path':path,'solidIndex':index,'worldBoundsMm':list(v),'worldDimensionsMm':dims,'faceCount':faces})
  index+=1;ex.Next()
for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
assert len(leaves)==57;assert len(candidates)==1 and candidates[0]['faceCount']==6;report={'schemaVersion':1,'toolSha256':sha(pathlib.Path(__file__)),'actualSources':expected,'indicatorLeafCount':len(leaves),'selectedConnectorSizedSolidCandidates':candidates,'detailedExactMPNComponentNotEstablished':True,'candidateNotAdopted':True,'limits':'Size-filter audit and unnamed6-face candidate are negative evidence only; no claim all merged assemblies lack connector faces. Own EE03 PCB exact MPN and manufacturer drawing/photograph, not this unnamedCAD, support reconstruction. Manual page2 dimensional interpretation remains explicit source review.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'leaves':len(leaves),'candidates':len(candidates),'adopted':False}))
