#!/usr/bin/env python3
"""Read-only actual source FPC/LCM envelope intersections, not physical stock-material certification."""
import argparse,pathlib,json,hashlib,itertools,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.BRepCheck import BRepCheck_Analyzer
p=argparse.ArgumentParser();p.add_argument('--source-assets',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args();A=args.source_assets;fs=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if fs(A/'source.stp')!='24d83bb6b1d8a7e449c779fbd9a6efe8c20009994e941b2efd18276b7dca2a56':raise ValueError('Wrong source')
r=STEPControl_Reader()
if r.ReadFile(str(A/'source.stp'))!=1:raise ValueError('Read source')
r.TransferRoots();ss=[]
for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 ex=TopExp_Explorer(r.OneShape(),kind)if avoid is None else TopExp_Explorer(r.OneShape(),kind,avoid)
 while ex.More():ss.append(ex.Current());ex.Next()
plan=json.loads((A/'model-plan.json').read_text());M=np.array(plan['matrixRows'])
if plan['id']!='seeed-xiao-ips-147'or M.tolist()!=[[-1.,0.,0.,0.],[0.,1.,0.,-25.],[0.,0.,-1.,1.835],[0.,0.,0.,1.]]:raise ValueError('Wrong declared source pose')
def bbox(shape):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(shape,b,False,False);v=b.Get();p=np.array([[x,y,z,1]for x,y,z in itertools.product([v[0],v[3]],[v[1],v[4]],[v[2],v[5]])]) @ M.T;return[p[:,:3].min(0).tolist(),p[:,:3].max(0).tolist()]
def volume(shape):g=GProp_GProps();BRepGProp.VolumeProperties_s(shape,g);return g.Mass()
ids=[1195,*range(1196,1204),1207,1208,1209,1375];data=[{'sourceComponent':i,'modelBoundsMm':bbox(ss[i]),'sourceBRepValid':BRepCheck_Analyzer(ss[i]).IsValid(),'actualSourceVolumeMm3':volume(ss[i]),'faces':sum(1 for _ in[]) }for i in ids]
for row in data:
 e=TopExp_Explorer(ss[row['sourceComponent']],TopAbs_FACE);n=0
 while e.More():n+=1;e.Next()
 row['faces']=n
rows=[]
for a,b in[(1195,1207),(1195,1208),(1195,1375),*[(i,1207)for i in range(1196,1204)]]:
 c=BRepAlgoAPI_Common(ss[a],ss[b]);c.Build()
 if not c.IsDone():raise ValueError('Common failed')
 rows.append({'sourcePair':[a,b],'actualBRepCommonVolumeMm3':volume(c.Shape())})
j={'schemaVersion':1,'productId':'seeed-xiao-ips-147','sourceCADsha256':fs(A/'source.stp'),'sourceMatrixRows':M.tolist(),'nativeShapes':data,'actualCommonOperations':len(rows),'nativeIntersections':rows,'sourceBodiesUnchanged':True,'noRuntimeOrModelWrites':True,'sourceEnvelopeMaterialIdentityAndPhysicalStockStackUnresolved':True,'noLCDLiftOpacityOrPartHidingToWaiveOverlap':True};args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(j,indent=2)+'\n');print(json.dumps({'shapes':data,'intersections':rows}))
