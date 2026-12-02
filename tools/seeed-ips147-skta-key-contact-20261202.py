#!/usr/bin/env python3
"""Independent BRep intersections of the actual reproduced own key exteriors and retained native parts."""
import argparse,pathlib,json,gzip,hashlib,tempfile,sys,runpy,io,contextlib,itertools,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.gp import gp_Trsf
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
p=argparse.ArgumentParser();p.add_argument('--evidence',type=pathlib.Path,required=True);p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--source-assets',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();E=a.evidence.resolve();W=pathlib.Path(__file__).resolve().parents[1];read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest();fs=lambda p:sha(p.read_bytes());cp=read(E/'change-plan.json');before=read(a.before/'model.json')
def require(v,n):
 if not v:raise ValueError(n)
def transform(s,M):
 tr=gp_Trsf();tr.SetValues(*[float(M[i,j])for i in range(3)for j in range(4)]);return BRepBuilderAPI_Transform(s,tr,True).Shape()
def bounds(s):
 b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);v=b.Get();return np.array([v[:3],v[3:]])
def positiveAABB(a,b):
 aa,bb=bounds(a),bounds(b);d=np.minimum(aa[1],bb[1])-np.maximum(aa[0],bb[0]);return float(np.prod(np.maximum(d,0)))
def commonVolume(a,b):
 c=BRepAlgoAPI_Common(a,b);c.Build();require(c.IsDone(),'BRep Common failed');g=GProp_GProps();BRepGProp.VolumeProperties_s(c.Shape(),g);return g.Mass()
with tempfile.TemporaryDirectory(prefix='ips147-skta-contact-')as tmp:
 T=pathlib.Path(tmp);O=T/'generated';oldargv=sys.argv[:]
 sys.argv=[str(W/'tools/seeed-ips147-skta-key-rebuild-20261202.py'),'--before',str(a.before),'--source-assets',str(a.source_assets),'--module-registration',str(E/'module-registration-fixture.json'),'--manufacturer-pdf',str(a.source_assets/'alps-skta-datasheet.pdf'),'--drawing-receipt',str(E/'manufacturer-drawing-receipt.json'),'--primary-read-receipt',str(E/'primary-product-read-review.json'),'--evidence',str(O)]
 try:
  with contextlib.redirect_stdout(io.StringIO()):generated=runpy.run_path(sys.argv[0],run_name='__main__')
 finally:sys.argv=oldargv
 for f in cp['files']:require(fs(O/'payload'/f['path'])==f['afterSha256'],'Contact audit must use actual exact reproduced candidate')
 new=[(name,transform(shape,M))for name,shape,M in generated['newPlacedShapes']];inside=[]
 for (na,sa),(nb,sb)in itertools.combinations(new,2):
  av=positiveAABB(sa,sb)
  if av>1e-8:inside.append({'shapePair':[na,nb],'positiveAABBVolumeMm3':av,'actualBRepCommonVolumeMm3':commonVolume(sa,sb)})
 r=STEPControl_Reader();require(r.ReadFile(str(a.source_assets/'source.stp'))==1,'SourceCAD read');r.TransferRoots();native=[]
 for kind,avoid in[(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  ex=TopExp_Explorer(r.OneShape(),kind)if avoid is None else TopExp_Explorer(r.OneShape(),kind,avoid)
  while ex.More():native.append(ex.Current());ex.Next()
 keep=sorted({i for part in before['parts']for i in part.get('sourceComponents',[])}-{1054});CM=np.array(read(a.before/'model-plan.json')['matrixRows']);external=[]
 for i in keep:
  original=transform(native[i],CM)
  for name,shape in new:
   av=positiveAABB(original,shape)
   if av>1e-8:external.append({'retainedSourceComponent':i,'newShape':name,'positiveAABBVolumeMm3':av,'actualBRepCommonVolumeMm3':commonVolume(original,shape)})
 report={'schemaVersion':1,'method':'Reproduce exact5 afterassets first, then actual BRep Common onlyfor positiveAABB candidates, using producer BRep objects in source model axes and original native retained shapes transformed with originalCAD matrix. Not a manufacturing/contact certification.','beforeModelSha256':fs(a.before/'model.json'),'afterModelSha256':cp['files'][0]['afterSha256'],'actualNewPreviewShapes':len(new),'retainedOriginalNativeTopologies':len(keep),'noOmittedT1BReferenceAddedAsDuplicateGeometry':True,'internalPositiveAABBCandidates':len(inside),'internalActualBRepCommonOperations':len(inside),'internalPositiveIntersectionCount':sum(x['actualBRepCommonVolumeMm3']>1e-7 for x in inside),'internalRows':inside,'externalPositiveAABBCandidates':len(external),'externalActualBRepCommonOperations':len(external),'externalPositiveIntersectionCount':sum(x['actualBRepCommonVolumeMm3']>1e-7 for x in external),'externalRows':external,'actualNativePCBExposedFaceNominalMountZMm':generated['seat'],'limits':['SKTA shoulder/dome/terminal profiles and gray are drawing/photo estimates; actual mountsurface is nativePCBface-.87, not exact physical solder thickness. Originalmodule1.11vsdesign1.6 unresolved.','Derived mainPCB/mask holes remain unchanged and on opposite hostface; do not claim this check revalidates complete layerstack or solder clearance.','Zero-volume boundary contact is not manufacturing fit proof. No part hidden/transparent to pass ray or intersection checks.']};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items()if k not in['internalRows','externalRows','limits']}))
