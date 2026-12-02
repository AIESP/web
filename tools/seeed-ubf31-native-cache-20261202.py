#!/usr/bin/env python3
"""Extract only pinned publicJ14 canonical vertices once for deterministic sameMPN reuse."""
import argparse,pathlib,hashlib,json,numpy as np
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
from OCP.BRep import BRep_Tool
ap=argparse.ArgumentParser();ap.add_argument('--native-cad',type=pathlib.Path,required=True);ap.add_argument('--expected-sha256',required=True);ap.add_argument('--output-cache',type=pathlib.Path,required=True);ap.add_argument('--receipt',type=pathlib.Path,required=True);a=ap.parse_args();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert sha(a.native_cad)==a.expected_sha256;doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));r=STEPCAFControl_Reader();r.SetNameMode(True);assert r.ReadFile(str(a.native_cad))==1;assert r.Transfer(doc);st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);found=[]
def name(l):
 n=TDataStd_Name();return n.Get().ToExtString()if l.FindAttribute(TDataStd_Name.GetID_s(),n)else''
def walk(l):
 ref=TDF_Label();isref=st.GetReferredShape_s(l,ref);source=ref if isref else l
 if name(l)=='J14':assert name(source)=='USB2_0_TYPE_C';found.append(st.GetShape_s(source));return
 seq=TDF_LabelSequence();st.GetComponents_s(source,seq)
 for i in range(1,seq.Length()+1):walk(seq.Value(i))
for i in range(1,roots.Length()+1):walk(roots.Value(i))
assert len(found)==1;s=found[0];BRepMesh_IncrementalMesh(s,.015,False,.15,True).Perform();ex=TopExp_Explorer(s,TopAbs_FACE);vertices=[];faces=0;degenerate=0
while ex.More():
 f=TopoDS.Face_s(ex.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(f,loc)
 if tri:
  for i in range(1,tri.NbTriangles()+1):
   ids=list(tri.Triangle(i).Get())
   if f.Orientation()==TopAbs_REVERSED:ids[1],ids[2]=ids[2],ids[1]
   points=[]
   for ix in ids:v=tri.Node(ix).Transformed(loc.Transformation());points.append([v.X(),v.Y(),v.Z()])
   points=np.array(points);n=np.cross(points[1]-points[0],points[2]-points[0]);length=np.linalg.norm(n)
   if length>1e-12:
    for v in points:vertices.append([*v,*(n/length)])
   else:degenerate+=1
 faces+=1;ex.Next()
values=np.array(vertices,dtype='<f4');a.output_cache.parent.mkdir(parents=True,exist_ok=True);np.save(a.output_cache,values);a.receipt.parent.mkdir(parents=True,exist_ok=True);receipt={'sourceCADsha256':a.expected_sha256,'sourceInstance':'J14','sourceDefinition':'USB2_0_TYPE_C','canonicalUnplacedNativeAssembly':True,'sourceFaces':faces,'removedDegenerateTriangles':degenerate,'vertexCount':len(values),'canonicalBoundsMm':[values[:,:3].min(0).tolist(),values[:,:3].max(0).tolist()],'cacheSha256':sha(a.output_cache),'cacheBytes':a.output_cache.stat().st_size,'format':'numpyfloat32littleendianNby6positionnormal','method':'DirectSTEPCAFread ofpinned57MBsource, fullnestedJ14shape; .015mm/.15radmesh; float32beforetargetrigidtransform explicit; nootherboardcomponents or inventedportgeometry'};a.receipt.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt))
