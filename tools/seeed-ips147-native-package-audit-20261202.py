import pathlib,json,hashlib,itertools,numpy as np
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.STEPControl import STEPControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label,TDF_LabelSequence
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_VERTEX
from OCP.BRep import BRep_Tool
from OCP.TopoDS import TopoDS
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--source-assets',type=pathlib.Path,required=True);parser.add_argument('--before',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);args=parser.parse_args();C=args.source_assets;E=args.before;M=np.array(json.loads((E/'model-plan.json').read_text())['matrixRows']);model=json.loads((E/'model.json').read_text());kept={i:p['name']for p in model['parts']for i in p.get('sourceComponents',[])};sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()

def require(v,n):
 if not v:raise ValueError(n)
require(sha(C/'source.stp')==model['artifacts']['source.stp'],'CAD')
def components(s):
 out=[]
 for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  e=TopExp_Explorer(s,kind)if avoid is None else TopExp_Explorer(s,kind,avoid)
  while e.More():out.append((e.Current(),str(kind)));e.Next()
 return out
def bounds(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);v=b.Get();xyz=np.array([[x,y,z,1]for x,y,z in itertools.product([v[0],v[3]],[v[1],v[4]],[v[2],v[5]])]) @ M.T;return np.round([xyz[:,:3].min(0),xyz[:,:3].max(0)],7).tolist()
def fingerprint(s):
 vs=TopExp_Explorer(s,TopAbs_VERTEX);pts=set()
 while vs.More():
  p=BRep_Tool.Pnt_s(TopoDS.Vertex_s(vs.Current()));pts.add(tuple(round(v,7)for v in(M @ np.array([p.X(),p.Y(),p.Z(),1]))[:3]));vs.Next()
 e=TopExp_Explorer(s,TopAbs_FACE);ar=[]
 while e.More():
  g=GProp_GProps();BRepGProp.SurfaceProperties_s(e.Current(),g);ar.append(round(g.Mass(),7));e.Next()
 return {'bounds':bounds(s),'vertices':sorted(pts),'areas':sorted(ar)}
r=STEPControl_Reader();require(r.ReadFile(str(C/'source.stp'))==1,'read');r.TransferRoots();shapes=components(r.OneShape());keys={}
for i,(s,kind)in enumerate(shapes):keys.setdefault((kind,str(bounds(s))),[]).append(i)
doc=TDocStd_Document(TCollection_ExtendedString('XmlXCAF'));r=STEPCAFControl_Reader();r.SetNameMode(True);require(r.ReadFile(str(C/'source.stp'))==1,'read');require(r.Transfer(doc),'transfer');st=XCAFDoc_DocumentTool.ShapeTool_s(doc.Main());roots=TDF_LabelSequence();st.GetFreeShapes(roots);rows=[]
def name(l):
 n=TDataStd_Name();return n.Get().ToExtString()if l.FindAttribute(TDataStd_Name.GetID_s(),n)else''
selected=['MICRO-RFB01','DF40C-30DP','AFE07-S15FMA-HF','ZTS6131','TS-1080S','T1B v2']
def walk(l,loc,path):
 ref=TDF_Label();isref=st.GetReferredShape_s(l,ref);src=ref if isref else l;loc=loc.Multiplied(st.GetLocation_s(l))if isref else loc;path=path+[{'instance':name(l),'definition':name(src)}];seq=TDF_LabelSequence();st.GetComponents_s(src,seq)
 if seq.Length()==0 and any(v in name(src)for v in selected):
  placed=st.GetShape_s(src).Moved(loc);mapped=[]
  for local,(s,kind)in enumerate(components(placed)):
   f=fingerprint(s);matches=[i for i in keys.get((kind,str(f['bounds'])),[])if fingerprint(shapes[i][0])==f];require(len(matches)==1,'Exact source identity '+str((name(src),local,matches)));i=matches[0];mapped.append({'localIndex':local,'sourceComponent':i,'boundsMm':f['bounds'],'faces':len(f['areas']),'fingerprintSha256':hashlib.sha256(json.dumps(f,sort_keys=True,separators=(',',':')).encode()).hexdigest(),'currentPart':kept.get(i),'currentlyRetained':i in kept})
  rows.append({'path':path,'boundsMm':bounds(placed),'mapped':mapped})
 for i in range(1,seq.Length()+1):walk(seq.Value(i),loc,path)
for i in range(1,roots.Length()+1):walk(roots.Value(i),TopLoc_Location(),[])
j={'productId':model['id'],'sourceCADsha256':sha(C/'source.stp'),'beforeModelSha256':sha(E/'model.json'),'selectedNativeLeaves':rows,'readOnlySourceComparison':True,'mutations':False};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(j,indent=2)+'\n');print(json.dumps([{'name':r['path'][-1]['definition'],'indices':[(p['sourceComponent'],p['currentlyRetained'],p['currentPart'])for p in r['mapped']],'bounds':r['boundsMm']}for r in rows],ensure_ascii=False))
