#!/usr/bin/env python3
"""Pin original STEP components and raw switch slices without adopting remeshed geometry."""
import argparse,gzip,hashlib,importlib.util,importlib.metadata,json,subprocess,tempfile
from pathlib import Path
import numpy as np
from OCP.BRep import BRep_Builder
from OCP.TopoDS import TopoDS_Compound
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeVertex
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.gp import gp_Pnt
CORE='507eaff0abb22a9c450703c942b023629214e49a'
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--source-root',type=Path,required=True);ap.add_argument('--frozen-evidence',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();id='waveshare-esp32-s3-touch-lcd-2-8-v1';base=a.source_root/'web/platform/assets'/id;meta=a.frozen_evidence/'payload/web/platform/assets'/id;m=json.loads((meta/'model.json').read_text());assert sha((meta/'model.json').read_bytes())=='0d42ed4e4abd1b0d912aec0e246e529459d27faa10dece5fa15f50aaec6c7634';plan=json.loads((meta/'model-plan.json').read_text());src=next(s for s in plan['sources']if s['file']=='source.stp.gz');stored=(base/'source.stp.gz').read_bytes();cad=gzip.decompress(stored);assert sha(cad)==src['sha256']and len(cad)==src['bytes'];binary=(base/m['binary']).read_bytes();assert sha(binary)==m['artifacts'][m['binary']];raw=np.frombuffer(gzip.decompress(binary),dtype='<f4');p=next(p for p in m['parts']if p['name']=='native-material-c3cfcd');whole=raw[p['byteOffset']//4:p['byteOffset']//4+p['vertexCount']*6].reshape(-1,6);helper=subprocess.check_output(['git','-C',str(a.source_root),'show',CORE+':tools/build-waveshare-models.py']);records=[];offset=0
 with tempfile.TemporaryDirectory(prefix='s3-switch-proof-')as temporary:
  temp=Path(temporary);step=temp/'source.step';step.write_bytes(cad);hp=temp/'pinned-builder.py';hp.write_bytes(helper);spec=importlib.util.spec_from_file_location('pinned_builder',hp);builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder);shapes=builder.topology(step);assert len(shapes)==453
  for index in [437,438,439]:
   shape=shapes[index];analytic=builder.bounds(shape);fresh=builder.tessellate(shape,.05,.25).astype('<f4');assert len(fresh)==5964;subset=whole[offset:offset+len(fresh)];exact=subset.tobytes()==fresh.tobytes();boundary=TopoDS_Compound();b=BRep_Builder();b.MakeCompound(boundary);explorer=TopExp_Explorer(shape,TopAbs_FACE)
   while explorer.More():b.Add(boundary,explorer.Current());explorer.Next()
   points=np.unique(subset[:,:3],axis=0);distances=[]
   for xyz in points:
    distance=BRepExtrema_DistShapeShape(BRepBuilderAPI_MakeVertex(gp_Pnt(*map(float,xyz))).Vertex(),boundary);distance.Perform();assert distance.IsDone();distances.append(float(distance.Value()))
   assert max(distances)<1e-5;support=float(subset[:,0].max());front=subset[abs(subset[:,0]-support)<1e-5];center=((front[:,:3].min(0)+front[:,:3].max(0))/2).astype(float);records.append({'sourceComponent':index,'rawVertexRangeInMaterialPart':[offset,offset+len(fresh)],'rawVertexCount':len(subset),'rawVertexBytesSha256':sha(subset.tobytes()),'rawBoundsMm':[subset[:,:3].min(0).astype(float).tolist(),subset[:,:3].max(0).astype(float).tolist()],'analyticOriginalStepBoundsMm':analytic.tolist(),'allUniqueRawVerticesToAnalyticFaceCompound':{'count':len(points),'maxDistanceMm':max(distances),'p95DistanceMm':float(np.percentile(distances,95)),'toleranceMm':1e-5,'solidInteriorZeroDistanceShortcutAvoided':True},'currentPinnedHelperRetessellationByteExact':exact,'currentRetessellationBytesSha256':sha(fresh.tobytes()),'retessellationNotAdopted':True,'actualOutwardCapSupport':{'normal':[1,0,0],'supportXmm':support,'supportVertices':len(front),'representativeCapCenterMm':center.tolist(),'scope':'Native wholepackage pick reference; not independent movingactuator/contacttravel.'}});offset+=len(fresh)
 assert offset==len(whole);receipt={'sourceOriginalSha256':sha(cad),'sourceOriginalBytes':len(cad),'sourceStoredSha256':sha(stored),'nativeComponents':453,'originalModelGeneratorSha256':m['provenance']['generatorSha256'],'currentPinnedHelper':{'coreCommit':CORE,'path':'tools/build-waveshare-models.py','sha256':sha(helper)},'versions':{'cadqueryOcp':importlib.metadata.version('cadquery-ocp'),'numpy':np.__version__},'records':records,'rawGeometrySelectedNotRemeshed':True,'negativeRetained':'Fresh helper tessellation is not byte-identical to original retained mesh; original generator SHA differs. No fresh triangle adopted; each raw slice remains original and every unique rawvertex is checked against exact original STEP faces.','wholeProductAccepted':False};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n');print(json.dumps([{'sourceComponent':r['sourceComponent'],'maxRawVertexToCadFaceMm':r['allUniqueRawVerticesToAnalyticFaceCompound']['maxDistanceMm'],'retessellationByteExact':r['currentPinnedHelperRetessellationByteExact'],'cap':r['actualOutwardCapSupport']['representativeCapCenterMm']}for r in records],indent=2))
if __name__=='__main__':main()
