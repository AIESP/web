#!/usr/bin/env python3
"""Retain component bounds from pinned official Seeed STEP topology.
Requires numpy and cadquery-ocp==7.8.1.1; preserves SOLID/SHELL/FACE traversal used
by the committed manufacturer importer. Bounding extrema are not mating planes.
"""
import argparse,hashlib,json,pathlib
import numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=pathlib.Path,required=True);ap.add_argument('--output',type=pathlib.Path,required=True);ap.add_argument('--all-components',action='store_true');ap.add_argument('ids',nargs='+');a=ap.parse_args();r=a.source_root/'web/platform/assets';a.output.mkdir(parents=True,exist_ok=True)
for pid in a.ids:
 p=r/pid;model=json.loads((p/'model.json').read_text());plan=json.loads((p/'model-plan.json').read_text());src=next(s for s in plan['sources'] if s.get('file')=='source.stp');sp=r/src.get('sharedAssetProductId',pid)/'source.stp';sourcehash=hashlib.sha256(sp.read_bytes()).hexdigest();assert sourcehash==src.get('retained',src)['sha256'];M=np.array(plan['matrixRows']);byindex={i:q['name'] for q in plan['parts'] for i in q.get('components',[]) if q['name'] not in ('soldermask-191919',)};reader=STEPControl_Reader();reader.ReadFile(str(sp));reader.TransferRoots();root=reader.OneShape();shapes=[]
 for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  exp=TopExp_Explorer(root,kind) if avoid is None else TopExp_Explorer(root,kind,avoid)
  while exp.More():shapes.append(exp.Current());exp.Next()
 if a.all_components:byindex={i:byindex.get(i,'omitted-source-component') for i in range(len(shapes))}
 out=[]
 for i in sorted(byindex):
  box=Bnd_Box();BRepBndLib.Add_s(shapes[i],box);lo=np.array(box.Get()[:3]);hi=np.array(box.Get()[3:]);vv=np.array([[x,y,z,1] for x in (lo[0],hi[0]) for y in (lo[1],hi[1]) for z in (lo[2],hi[2])])@M.T;bb=[vv[:,:3].min(0).tolist(),vv[:,:3].max(0).tolist()];out.append({'component':i,'part':byindex[i],'boundsMm':bb})
 value={'productId':pid,'sourceId':src['id'],'sourceSha256':sourcehash,'method':'OCP7.8.1.1 BRepBndLib.Add, transformed by retained rigid model-plan matrix','matrixRows':M.tolist(),'components':out};(a.output/(pid+'-cad-bounds.json')).write_text(json.dumps(value,indent=2)+'\n');print(pid,len(out),flush=True)
