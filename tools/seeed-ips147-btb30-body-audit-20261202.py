import pathlib,json,hashlib,itertools,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE,TopAbs_ON,TopAbs_IN
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--source-assets',type=pathlib.Path,required=True);parser.add_argument('--before',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path,required=True);parser.add_argument('--strict-solid-classification',action='store_true');args=parser.parse_args();C=args.source_assets;B=args.before;sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();m=json.loads((B/'model.json').read_text());plan=json.loads((B/'model-plan.json').read_text());M=np.array(plan['matrixRows']);inv=np.linalg.inv(M)

def require(v,n):
 if not v:raise ValueError(n)
require(sha(C/'source.stp')==m['artifacts']['source.stp']=='24d83bb6b1d8a7e449c779fbd9a6efe8c20009994e941b2efd18276b7dca2a56','CAD');require(sha(B/'model.json')=='6482d66a7e8db34f68e1ce00987be4b7d0f1fd7e8a576fd35401f8242949a22b'and sha(B/'geometry.bin')==m['artifacts']['geometry.bin'],'Exact RF prior bytes');r=STEPControl_Reader();r.ReadFile(str(C/'source.stp'));r.TransferRoots();shapes=[]
for k,av in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 e=TopExp_Explorer(r.OneShape(),k)if av is None else TopExp_Explorer(r.OneShape(),k,av)
 while e.More():shapes.append(e.Current());e.Next()
def bounds(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);v=b.Get();xyz=np.array([[x,y,z,1]for x,y,z in itertools.product([v[0],v[3]],[v[1],v[4]],[v[2],v[5]])]) @ M.T;return np.array([xyz[:,:3].min(0),xyz[:,:3].max(0)])
body=shapes[1054];bb=bounds(body);part=next(p for p in m['parts']if 1054 in p.get('sourceComponents',[]));raw=(B/'geometry.bin').read_bytes();verts=np.frombuffer(raw,dtype='<f4',count=part['vertexCount']*6,offset=part['byteOffset']).reshape(-1,6);tris=verts.reshape(-1,3,6);mask=((tris[:,:,:3]>=bb[0]-2e-5)&(tris[:,:,:3]<=bb[1]+2e-5)).all(axis=(1,2));selected=tris[mask];residual=tris[~mask];require(len(selected)>0 and len(residual)>0,'Nonempty disjoint body split');unique=np.unique(selected[:,:,:3].reshape(-1,3),axis=0);classifier=BRepClass3d_SolidClassifier(body);states={};outside=[]
for p in unique:
 q=inv @ np.r_[p,1];classifier.Perform(gp_Pnt(*q[:3]),2e-5);s=str(classifier.State());states[s]=states.get(s,0)+1
 if classifier.State()not in[TopAbs_ON,TopAbs_IN]:outside.append(p.tolist())
other=[]
for i in part['sourceComponents']:
 if i==1054:continue
 b=bounds(shapes[i]);extent=np.minimum(b[1],bb[1])-np.maximum(b[0],bb[0]);other.append({'sourceComponent':i,'boundsMm':b.tolist(),'separatedFromBodyBBox':bool((extent<0).any()),'separationPerAxisMm':extent.tolist()})
require(all(r['separatedFromBodyBBox']for r in other),'Other packed source overlaps BTB selection bounding box')
contactRows=[]
for i in range(1055,1089):
 s=shapes[i];e=TopExp_Explorer(s,TopAbs_FACE);n=0
 while e.More():n+=1;e.Next()
 g=GProp_GProps();BRepGProp.VolumeProperties_s(s,g);contactRows.append({'sourceComponent':i,'boundsMm':bounds(s).tolist(),'faces':n,'volumeMm3':g.Mass()})
out={'schemaVersion':1,'beforeModelSha256':sha(B/'model.json'),'beforeGeometrySha256':sha(B/'geometry.bin'),'sourceCADsha256':sha(C/'source.stp'),'sourceMatrixRows':M.tolist(),'originalPackedPart':part,'nativeBodySourceComponent':1054,'nativeBodyBoundsMm':bb.tolist(),'originalPackedVertices':len(verts),'selectedBodyVertices':len(selected)*3,'residualPackedVertices':len(residual)*3,'selectedOriginalBodyBytesSha256':hashlib.sha256(selected.tobytes()).hexdigest(),'residualOriginalBytesSha256':hashlib.sha256(residual.tobytes()).hexdigest(),'originalPackedVertexPartitionExact':len(selected)*3+len(residual)*3==len(verts),'allBodyVerticesActualNativeBRepClassified':not outside,'outsideBodyVertices':outside,'uniqueBodyVertices':len(unique),'classifierStates':states,'classificationToleranceMm':2e-5,'classificationToleranceRole':'Only float32 source-position attribution, not a manufacturing fit tolerance','otherPackedSourcesDisjoint':other,'originalMissingNativeContactSolids':contactRows,'sourceContactsCount':len(contactRows),'geometryMutations':False,'initialStrict2eMinus5ClassificationNegativePreserved':bool(outside),'limits':['Read-only ownership/byte partition, not yet geometry adoption. SameSKU populated unplugged BTB photo and exact source cavity/contacts still require visual registration.','NativeDF40C label is CAD-reference; exact supplier/revision or every shipped assembly is not certified. No pin/electrical map added.']};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({k:v for k,v in out.items()if k not in['originalMissingNativeContactSolids','otherPackedSourcesDisjoint','originalPackedPart','sourceMatrixRows']}))

if args.strict_solid_classification and outside:raise ValueError('Initial allONorIN source attribution criterion rejected37OUT; preserve negative and use independent actualface-distance evidence, never widen threshold')
