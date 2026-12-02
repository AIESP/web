import pathlib,json,hashlib,itertools,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.TopoDS import TopoDS_Compound
from OCP.BRep import BRep_Builder
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeVertex
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--source-assets',type=pathlib.Path,required=True);parser.add_argument('--before',type=pathlib.Path,required=True);parser.add_argument('--body-audit',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);args=parser.parse_args();C=args.source_assets;B=args.before;a=json.loads(args.body_audit.read_text());M=np.array(a['sourceMatrixRows']);inv=np.linalg.inv(M);r=STEPControl_Reader();r.ReadFile(str(C/'source.stp'));r.TransferRoots();shapes=[]

sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if sha(C/'source.stp')!=a['sourceCADsha256']or sha(B/'model.json')!=a['beforeModelSha256']or sha(B/'geometry.bin')!=a['beforeGeometrySha256']:raise ValueError('Distance actual input SHA guard')

for k,av in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 e=TopExp_Explorer(r.OneShape(),k)if av is None else TopExp_Explorer(r.OneShape(),k,av)
 while e.More():shapes.append(e.Current());e.Next()
body=shapes[1054];compound=TopoDS_Compound();builder=BRep_Builder();builder.MakeCompound(compound);e=TopExp_Explorer(body,TopAbs_FACE)
while e.More():builder.Add(compound,e.Current());e.Next()
part=a['originalPackedPart'];raw=(B/'geometry.bin').read_bytes();tris=np.frombuffer(raw,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,3,6);bb=np.array(a['nativeBodyBoundsMm']);mask=((tris[:,:,:3]>=bb[0]-2e-5)&(tris[:,:,:3]<=bb[1]+2e-5)).all(axis=(1,2));unique=np.unique(tris[mask][:,:,:3].reshape(-1,3),axis=0);rows=[]
for p in unique:
 q=inv @ np.r_[p,1];d=BRepExtrema_DistShapeShape(BRepBuilderAPI_MakeVertex(gp_Pnt(*q[:3])).Vertex(),compound)
 if not d.IsDone():raise ValueError('Surface distance operation failed')
 rows.append({'positionMm':p.tolist(),'actualDistanceToSourceBodySurfaceMm':d.Value(),'priorStrictClassifierOutside':p.tolist()in a['outsideBodyVertices']})
out={'schemaVersion':1,'sourceCADsha256':a['sourceCADsha256'],'beforeModelSha256':a['beforeModelSha256'],'nativeSourceBodyBRepValid':BRepCheck_Analyzer(body).IsValid(),'uniqueOriginalBodyVertices':len(rows),'independentSurfaceDistanceMethod':'Actual original body faces compound, not the solid interior; no ray epsilon or point-coordinate changes. Prior37 OUT and37 IN solid-classifier results retained as negative.','maximumActualDistanceToSourceBodySurfaceMm':max(r['actualDistanceToSourceBodySurfaceMm']for r in rows),'priorOutsideMaximumActualSurfaceDistanceMm':max(r['actualDistanceToSourceBodySurfaceMm']for r in rows if r['priorStrictClassifierOutside']),'withinOriginal2eMinus5AttributionTolerance':all(r['actualDistanceToSourceBodySurfaceMm']<=2e-5 for r in rows),'rows':rows,'mutations':False};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({k:v for k,v in out.items()if k!='rows'}))
