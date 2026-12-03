#!/usr/bin/env python3
"""Register own096 KiCad oval lands against independent native board/holes/old pad centres."""
import argparse,pathlib,json,hashlib,importlib.util,itertools,numpy as np
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID,TopAbs_SHELL,TopAbs_FACE
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib

def require(v,n):
 if not v:raise ValueError(n)
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for n in ['before','source-assets','pcb','output']:p.add_argument('--'+n,type=pathlib.Path,required=True)
 a=p.parse_args();W=pathlib.Path(__file__).resolve().parents[1];sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();m=json.loads((a.before/'model.json').read_text());require(sha(a.before/'model.json')=='64ed3170453977b8ff266a6f293c45e60e9d3832c6543f7b0620dfadc0fdc36d','Own096 RF final before');require(sha(a.pcb)=='5d10bf75e3f37016f693af46bf81805cb45d0c543558c814971a8c7264bff0a6','Actual own096 PCB');require(sha(a.source_assets/'source.stp')==m['artifacts']['source.stp']=='63b50ed6999b1c30703467371548a2994077a7a58fecdee2cf707c8be3aaa495','Own096 CAD')
 sp=importlib.util.spec_from_file_location('pcb',W/'tools/derive-seeed-pcb-plans.py');pcb=importlib.util.module_from_spec(sp);sp.loader.exec_module(pcb);tree=pcb.parse(a.pcb.read_text());props=lambda f:{x[1]:x[2]for x in pcb.elems(f,'property')};fps=list(pcb.elems(tree,'footprint'));edges=[r for r in tree if isinstance(r,list)and r[0].startswith('gr_')and pcb.one(r,'layer')==['Edge.Cuts']];points=np.array([list(map(float,e[1:3]))for r in edges for e in r[1:]if isinstance(e,list)and e[0]in['start','end','mid']]);pb=np.array([points.min(0),points.max(0)]);M=np.array(m['sourceTransform']['matrixRows']);reader=STEPControl_Reader();require(reader.ReadFile(str(a.source_assets/'source.stp'))==1,'Read ownCAD');reader.TransferRoots();shapes=[]
 for kind,avoid in [(TopAbs_SOLID,None),(TopAbs_SHELL,TopAbs_SOLID),(TopAbs_FACE,TopAbs_SHELL)]:
  ex=TopExp_Explorer(reader.OneShape(),kind)if avoid is None else TopExp_Explorer(reader.OneShape(),kind,avoid)
  while ex.More():shapes.append(ex.Current());ex.Next()
 def bounds(s):
  b=Bnd_Box();BRepBndLib.AddOptimal_s(s,b,False,False);v=b.Get();xyz=np.array([[x,y,z,1]for x,y,z in itertools.product([v[0],v[3]],[v[1],v[4]],[v[2],v[5]])]) @ M.T;return np.array([xyz[:,:3].min(0),xyz[:,:3].max(0)])
 native=bounds(shapes[1316]);B=-np.eye(2);origin=native[:,:2].mean(0)+pb.mean(0);mapped=np.array([origin-pb[1],origin-pb[0]]);edgeResidual=float(np.max(np.abs(mapped-native[:,:2])));require(edgeResidual<1e-7,'Own host four edges')
 cylinders=[];ex=TopExp_Explorer(shapes[1316],TopAbs_FACE);fi=0
 while ex.More():
  ad=BRepAdaptor_Surface(TopoDS.Face_s(ex.Current()))
  if ad.GetType()==GeomAbs_Cylinder and abs(ad.Cylinder().Radius()-1.25)<1e-7:
   c=ad.Cylinder();q=c.Location();pt=(M @ np.array([q.X(),q.Y(),q.Z(),1]))[:3];cylinders.append({'sourceFace':fi,'centerXYMm':pt[:2].tolist(),'radiusMm':c.Radius()})
  fi+=1;ex.Next()
 require(len(cylinders)==4,'Four actual native NPTH cylinders');holes=[]
 for f in fps:
  if not props(f).get('Reference','').startswith('H'):continue
  pad=list(pcb.elems(f,'pad'))[0];require(pad[2]=='np_thru_hole'and pcb.one(pad,'drill')==['2.5'],'Own NPTH spec');at=np.array(list(map(float,pcb.one(f,'at')[:2])));xy=origin+B @ at;closest=min(cylinders,key=lambda c:np.linalg.norm(xy-c['centerXYMm']));res=float(np.linalg.norm(xy-closest['centerXYMm']));require(res<1e-7,'Independent own mounting hole');holes.append({'reference':props(f)['Reference'],'sourcePCBXYMm':at.tolist(),'mappedXYMm':xy.tolist(),'actualCAD':closest,'residualMm':res})
 require(len(holes)==4,'Four own PCB holes');setup=list(pcb.elems(tree,'setup'))[0];require(pcb.one(setup,'pad_to_mask_clearance')==['0'],'Actual global mask clearance');lands=[]
 for f in fps:
  ref=props(f).get('Reference','')
  if not ref.startswith('TP')or ref=='TP1':continue
  pad=list(pcb.elems(f,'pad'))[0];require(pad[3]=='oval'and pcb.one(pad,'size')==['1.2','2'] and pcb.one(pad,'at')[:2]==['0','0'],'Own oval footprint');require(not pcb.one(pad,'solder_mask_margin')and not pcb.one(f,'solder_mask_margin'),'No unhandled mask override');at=np.array(list(map(float,pcb.one(f,'at')[:2])));xy=origin+B @ at;angle=float(pcb.one(f,'at')[2])if len(pcb.one(f,'at'))>2 else 0;layer=pcb.one(f,'layer')[0];horizontal=abs(angle)%180==90;lands.append({'reference':ref,'sourcePCBXYMm':at.tolist(),'mappedCenterXYMm':xy.tolist(),'sourceFootprint':f[1],'sourceFootprintAngleDegrees':angle,'nativeLayer':layer,'modelSide':'front'if layer=='B.Cu'else'back','normal':[0,0,1]if layer=='B.Cu'else[0,0,-1],'sourcePadSizeMm':[1.2,2.0],'mappedOvalSizeXYMm':[2.0,1.2]if horizontal else[1.2,2.0],'sourceMaskClearanceMm':0,'sourceNet':pcb.one(pad,'net'),'basis':'own096 actual PCB nominal XY oval; no electrical mapping or measured plating claim'})
 require(len(lands)==19,'Nineteen own096 exposed ovals');old=[]
 for anchor in m['connectorAnchors']:
  if anchor['id']not in['front-contact-pads','back-contact-pads']:continue
  for pt in anchor['mouthViewSamplesMm']:
   side='front'if anchor['id']=='front-contact-pads'else'back';candidates=[p for p in lands if p['modelSide']==side];closest=min(candidates,key=lambda p:np.linalg.norm(np.array(pt[:2])-p['mappedCenterXYMm']));res=float(np.linalg.norm(np.array(pt[:2])-closest['mappedCenterXYMm']));require(res<1e-7,'Independent nine native pad centres');old.append({'oldAnchorId':anchor['id'],'oldActualSampleMm':pt,'ownPCBReference':closest['reference'],'centerResidualMm':res})
 require(len(old)==9,'Nine independent old native centres');stackup=list(pcb.elems(setup,'stackup'))[0];cu=[{'layer':r[1],'nominalThicknessMm':float(pcb.one(r,'thickness')[0])}for r in pcb.elems(stackup,'layer')if r[1]in['F.Cu','B.Cu']];require(all(r['nominalThicknessMm']==.035 for r in cu),'Own nominal copper thickness')
 j={'schemaVersion':1,'productId':m['id'],'beforeModelSha256':sha(a.before/'model.json'),'sourceCADsha256':sha(a.source_assets/'source.stp'),'sourcePCBsha256':sha(a.pcb),'sourceMatrixRows':M.tolist(),'sourcePCBXYToModelXYRows':B.tolist(),'sourcePCBXYToModelXYTranslationMm':origin.tolist(),'sourcePCBOutlineBoundsMm':pb.tolist(),'actualNativeHostBoardBoundsMm':native.tolist(),'mappedOutlineBoundsMm':mapped.tolist(),'maximumFourEdgeResidualMm':edgeResidual,'derivation':'Own board rigid -I XY orientation; translation from own board outline centres, independently checked four actual cylindrical mounting holes and all nine old native pad centres. No scale fit, no147/EE placement transfer.','actualMountingHoleChecks':holes,'actualPriorNativePadCentreChecks':old,'sourceNominalCopperThickness':cu,'nativePreviewFoilThicknessMm':.04,'foilThicknessDifferenceMm':.005,'thicknessScope':'Old native .04mm foil/seat is a preview reference, own KiCad nominal Cu is .035mm; do not call actual measured plating or complete source stack. This stage targets supported XY exterior/real mask apertures.','sourcePadMaskClearanceMm':0,'newOrdinalSignalsNotAssumed':True,'lands':sorted(lands,key=lambda x:int(x['reference'][2:])),'TP1ExcludedReason':'Separate circular VBAT testpad at model[3,-14] beside components, not part of demonstrated nineteen-photo-oval scope; no claim of all PCB internals.','sourceConflict':'Old STEP/copper mask footprints use round1.2mm holes for these pads; actual current ownPCB has1.2x2 oval, consistent with two retained sameSKU photos. Original source/version conflict and old d87 native-circle evidence must remain historical, no old GPU resigning.'};a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(j,indent=2)+'\n');print(json.dumps({'translationMm':origin.tolist(),'maximumFourEdgeResidualMm':edgeResidual,'actualHoleChecks':len(holes),'oldNativeCentreChecks':len(old),'sourceOvalLandCount':len(lands)}))
if __name__=='__main__':main()
