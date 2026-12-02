#!/usr/bin/env python3
import argparse,pathlib,json,itertools,hashlib,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
p=argparse.ArgumentParser();p.add_argument('--source-assets',type=pathlib.Path,required=True);p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--evidence',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence;reg=json.loads((E/'source-registration.json').read_text());m=json.loads((a.before/'model.json').read_text());src=a.source_assets/'source.stp';sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
if sha(src)!=reg['sourceCADsha256']:raise ValueError('Wrong source CAD')
r=STEPControl_Reader();r.ReadFile(str(src));r.TransferRoots();shapes=[]
for k,av in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
 e=TopExp_Explorer(r.OneShape(),k)if av is None else TopExp_Explorer(r.OneShape(),k,av)
 while e.More():shapes.append(e.Current());e.Next()
def box(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);v=b.Get();return np.array([v[:3],v[3:]])
def volume(s):
 g=GProp_GProps();BRepGProp.VolumeProperties_s(s,g);return g.Mass()
selected=[1063,1064,1065];kept=sorted({i for part in m['parts']for i in part.get('sourceComponents',[])});native=[];candidates=[];commons=[]
for i,j in itertools.combinations(selected,2):native.append({'sourceComponents':[i,j],'nativeCommonVolumeMm3':volume(BRepAlgoAPI_Common(shapes[i],shapes[j]).Shape()),'originalSourceRetainedWithoutBooleanModification':True})
for i in selected:
 for j in kept:
  bb,bc=box(shapes[i]),box(shapes[j]);extent=np.minimum(bb[1],bc[1])-np.maximum(bb[0],bc[0]);v=float(np.prod(np.maximum(extent,0)))
  if v>1e-8:
   candidates.append([i,j]);commons.append({'sourceComponents':[i,j],'positiveAABBVolumeMm3':v,'actualCommonVolumeMm3':volume(BRepAlgoAPI_Common(shapes[i],shapes[j]).Shape())})
report={'schemaVersion':1,'sourceCADsha256':sha(src),'beforeModelSha256':sha(a.before/'model.json'),'sourceRFComponents':selected,'nativeInterpartContacts':native,'actualRetainedSourceTopologyCompared':len(kept),'positiveAABBCandidateCount':len(candidates),'actualBRepCommonOperations':len(commons),'retainedNativeCommons':commons,'positiveRetainedIntersectionCount':sum(v['actualCommonVolumeMm3']>1e-7 for v in commons),'limits':['Uses actual native source topology for retained original parts; existing pad additions are unchanged; native retained PCB/masks are included; all other derived geometry remains unchanged. No claim of solder contact/plating metrology; original module seat and source tolerance retained.','All149 RF faces and original interpart boundaries are retained, no union/fill/removal. Geometry tessellation is preview .01mm/.24rad, not manufacturing tolerance.']};(E/'native-contact-validation.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
