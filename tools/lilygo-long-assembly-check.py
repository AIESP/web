#!/usr/bin/env python3
"""All selected Long closed-assembly BRep pairs, retaining source negatives."""
import argparse,hashlib,importlib.util,itertools,json,time,io
from pathlib import Path
import numpy as np
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.TopoDS import TopoDS,TopoDS_Shape
from OCP.BRepTools import BRepTools
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.collections import List_TopoDS_Shape as TopTools_ListOfShape
from OCP.BRep import BRep_Builder
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.gp import gp_Vec
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);reg=json.loads((r/'source-registration.json').read_text());basic=cad.shapes(r/'sources/H685-PCB-3D.stp');full=cad.shapes(r/'sources/T-Display-S3-Long-Shell.stp');T=np.array(reg['fineBoardToBasicAssemblyMatrixRows']);D=np.array(reg['displayModuleToBasicAssemblyMatrixRows']);parts=[{'name':'basic-'+str(i),'shape':basic[i],'scope':'mechanical-source'}for i in range(1,29)]+[{'name':'fine-'+str(i),'shape':cad.move(full[i],T),'scope':'mechanical-source'if i==35 or 36<=i<=49 else'electronic-source'}for i in range(35,316)if i not in[267,268]]+[{'name':'display-native-module','shape':cad.move(full[0],D),'scope':'mechanical-source'}];e=TopExp_Explorer(basic[13],TopAbs_FACE);f=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());gap=reg['carrierRearZRawMm']-reg['fineBoardFrontZRawMm'];parts.append({'name':'estimated-bearing-seat','shape':BRepPrimAPI_MakePrism(f,gp_Vec(0,0,-gap)).Shape(),'scope':'derived-estimate'});derived=json.loads((r/'omitted-carrier-reconstruction-draft.json').read_text())
antenna=json.loads((r/'photo-antenna-reconstruction.json').read_text())if(r/'photo-antenna-reconstruction.json').exists()else{'parts':[]}
for q in derived['parts']+antenna['parts']:
 p=a.cache_dir/q['derivedBrepFilename'];assert hashlib.sha256(p.read_bytes()).hexdigest()==q['derivedBrepSha256'];s=TopoDS_Shape();assert BRepTools.Read_s(s,str(p),BRep_Builder());parts.append({'name':q['name'],'shape':s,'scope':'derived-estimate'})
def brep_sha(shape):
 stream=io.BytesIO();BRepTools.Write_s(shape,stream);return hashlib.sha256(stream.getvalue()).hexdigest()
for q in parts:q['bounds']=cad.bounds(q['shape']);q['beforeBrepSha256']=brep_sha(q['shape'])
candidates=[];rows=[];total=len(parts)*(len(parts)-1)//2
for x,y in itertools.combinations(parts,2):
 b,c=x['bounds'],y['bounds'];extent=np.minimum(b[1],c[1])-np.maximum(b[0],c[0])
 if min(extent)>1e-7:candidates.append((x,y))
start=time.monotonic();print('ALL-PAIR',len(parts),'BRep parts,',total,'pairs,',len(candidates),'positive AABB candidates',flush=True)
for j,(x,y)in enumerate(candidates):
 row={'a':x['name'],'b':y['name'],'scopeA':x['scope'],'scopeB':y['scope']}
 try:
  arguments=TopTools_ListOfShape();arguments.Append(BRepBuilderAPI_Copy(x['shape'],True,False).Shape());tools=TopTools_ListOfShape();tools.Append(BRepBuilderAPI_Copy(y['shape'],True,False).Shape());operation=BRepAlgoAPI_Common();operation.SetNonDestructive(True);operation.SetArguments(arguments);operation.SetTools(tools);operation.Build();assert operation.IsDone();row['intersectionMm3']=cad.volume(operation.Shape());row['status']='computed'
 except Exception as error:row.update(status='nativeBooleanFailed',error=type(error).__name__,intersectionMm3=None);print('BOOLEAN FAILED',x['name'],y['name'],flush=True)
 rows.append(row)
 if j%100==0:print('CHECKED',j,'of',len(candidates),'elapsed',round(time.monotonic()-start,2),flush=True)
source_hashes=[{'part':q['name'],'beforeBrepSha256':q['beforeBrepSha256'],'afterBrepSha256':brep_sha(q['shape'])}for q in parts];positive=[q for q in rows if q['intersectionMm3']is not None and q['intersectionMm3']>1e-6];out={'actualBrepParts':len(parts),'allUnorderedPairs':total,'positiveAabbCandidatePairs':len(candidates),'culledNoPositiveAabbPairs':total-len(candidates),'positiveVolumeThresholdMm3':1e-6,'pairs':rows,'positivePairs':positive,'unresolvedBooleanPairs':[q for q in rows if q['status']!='computed'],'sourceInternalElectronicRelationshipsNotManufacturingCertified':True,'derivedReferenceCarriersAndSeatRemainEstimates':True,'noSourceBodiesMovedToAvoidIntersections':True,'sourceFineBoardRegistration':T.tolist(),'sourceDisplayRegistration':D.tolist(),'booleanInputsIndependentDeepCopies':True,'booleanNonDestructiveSetBeforeFirstBuild':True,'sourceBrepChecks':source_hashes,'allSourceAndDerivedBrepBytesUnchanged':all(q['beforeBrepSha256']==q['afterBrepSha256']for q in source_hashes),'stage23FrozenOrAccepted':False};(r/'closed-assembly-all-brep-pairs-draft.json').write_text(json.dumps(out,indent=2)+'\n');print('ALL-PAIR DONE positive',len(positive),'elapsed',round(time.monotonic()-start,2),flush=True)
