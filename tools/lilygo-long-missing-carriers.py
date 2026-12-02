#!/usr/bin/env python3
"""Rebuild omitted Long BAT/FPC bodies from exact board/photo + maker drawings.

Outer reference dimensions are not a current-production BOM or mating claim.
Hidden cavity/latch profiles and FPC in-board orientation remain estimates.
"""
import argparse,hashlib,importlib.util,itertools,json
from pathlib import Path
import numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakePrism
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepTools import BRepTools
from OCP.BRep import BRep_Builder
from OCP.TopoDS import TopoDS_Compound,TopoDS
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE
from OCP.gp import gp_Pnt,gp_Vec
def load():
 spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def write(p,v):p.write_text(json.dumps(v,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;cad=load();reg=json.loads((r/'source-registration.json').read_text());dwg=json.loads((r/'source-board-dwg-registration.json').read_text());basic=cad.shapes(r/'sources/H685-PCB-3D.stp');full=cad.shapes(r/'sources/T-Display-S3-Long-Shell.stp');T=np.array(reg['fineBoardToBasicAssemblyMatrixRows']);D=np.array(reg['displayModuleToBasicAssemblyMatrixRows']);parts={};records=[]
 def box(lo,hi):return BRepPrimAPI_MakeBox(gp_Pnt(*lo),*(np.array(hi)-lo).tolist()).Shape()
 def cut(s,tool):
  op=BRepAlgoAPI_Cut(s,tool);op.Build();assert op.IsDone();out=op.Shape();assert BRepCheck_Analyzer(out).IsValid();return out
 def compound(items):
  s=TopoDS_Compound();b=BRep_Builder();b.MakeCompound(s)
  for item in items:b.Add(s,item)
  return s
 def add(name,s,color,basis,sourceids,**extra):
  assert BRepCheck_Analyzer(s).IsValid()and cad.volume(s)>0;parts[name]=s;records.append({'name':name,'color':color,'basis':basis,'sourceIds':sourceids,'boundsMm':cad.bounds(s).tolist(),'volumeMm3':cad.volume(s),'estimated':True,**extra})
 # Supplier 2P footprint and photo place this body on the visible rear face.
 # GH top-entry reference is the visual interpretation of the visible cavity;
 # generic PH footprint vs labelled GH identity is deliberately not resolved.
 bat=next(q for q in dwg['components']if q['sourceFootprintName'].startswith('PH_2P'));cx,datum_y=bat['nativeXYMm'];cy=datum_y+.8;rear=reg['basicRearFace']['zRawMm'];front=rear-4.25;ylo=cy-2.025;yhi=cy+2.025;outer=box([cx-2.875,ylo,front],[cx+2.875,yhi,rear]);cavity=box([cx-1.975,ylo+.65,front+.65],[cx+1.975,yhi+.1,rear-.65]);roof_window=box([cx-1.5,yhi-1.3,front-.1],[cx+1.5,yhi+.1,front+.66]);housing=cut(cut(outer,cavity),roof_window);bids=['long-stage23-board-dwg','long-stage23-pinmap-current','long-stage23-jst-gh-dimensions'];basis='ExactSKU rear/oblique photographs show a+Y side-facing battery opening and top latch window at the registered PH2P1.25 footprint. JST-GH1.25 is the photo label; GH maker side-entry reference supplies5.75width/4.05depth/4.25height. Generic PH versus labelledGH identity, .8mm footprint offset, cavity/latch/hidden profiles remain estimates; no OEM purchase, pin1/polarity/mating or production revision certificate. Rejected top-entry−Z2a2f model and photo comparison are retained as a negative, not inherited as direction evidence.'
 add('battery-photo-rebuilt-2p-housing',housing,'#dedfd1',basis,bids,dimensionUncertaintyMm={'outerEnvelope':.3,'hiddenDepth':.5,'datumOffsetY':.3},cavityOpeningCentreMm=[cx,yhi,(front+rear)/2],cavityNormalInEstimatedModel=[0,1,0],officialPartNumberUnresolved=True,photoObservedSideEntryAndTopLatchWindow=True)
 contacts=[box([cx+dx-.1,ylo+.65,(front+rear)/2-.1],[cx+dx+.1,yhi-.7,(front+rear)/2+.1])for dx in[-.625,.625]];add('battery-reference-2p-contact-tips',compound(contacts),'#b6bbae','Two side-entry reference contact tips at declared1.25mm pitch, inside reconstructed cavity and touching its rear wall; exact bends/tail routing, pin1 and polarity unknown.',bids)
 lugs=[box([cx+sgn*3.175-.30,cy-1.45,rear-.18],[cx+sgn*3.175+.30,cy-.75,rear])for sgn in[-1,1]];add('battery-reference-reinforcement-lugs',compound(lugs),'#aab1a8','Estimated visible rear reinforcement tabs from sourcefootprint side-extents and GH reference; no hidden pad routing.',bids)
 # The native coarse supply's raised green15×5×2box is an oversized proxy,
 # not the PCB thickness or an actual detailed connector. Its independent
 # centre and the named31P/.30 footprint constrain the replacement's datum.
 proxy_top_z=cad.bounds(basic[0])[1,2];proxy_face_bounds=[];ex=TopExp_Explorer(basic[0],TopAbs_FACE)
 while ex.More():
  b=cad.bounds(ex.Current())
  if abs(b[0,2]-proxy_top_z)<1e-6 and abs(b[1,2]-proxy_top_z)<1e-6:proxy_face_bounds.append(b)
  ex.Next()
 assert len(proxy_face_bounds)==1;proxy_bounds=proxy_face_bounds[0];proxy_y=proxy_bounds.mean(0)[1];fpc_x=next(q for q in dwg['components']if q['sourceFootprintName'].startswith('FPC_SMD_31'))['nativeXYMm'][0];base=reg['fineBoardFrontZRawMm'];ylo=proxy_y-3.35/2;yhi=proxy_y+3.35/2;body=box([fpc_x-5.4,ylo,base],[fpc_x+5.4,yhi,base+1]);mouth=box([fpc_x-4.825,ylo-.1,base+.25],[fpc_x+4.825,ylo+1.8,base+.65]);latch=box([fpc_x-4.825,ylo,base+.75],[fpc_x+4.825,ylo+.8,base+1]);body=cut(cut(body,mouth),latch);fids=['long-stage23-board-cad','long-stage23-board-dwg','long-stage23-hdgc-fpc-drawing'];fbasis='Manufacturer board footprint explicitlynames HDGC0.3K-QX31PWB-B; original coarsegreenproxy supplies only a site/envelope. HDGC-authored familydrawing(mirrored by distributor) gives31P/.30,10.80outerlength,3.35depth,1.00height. Reconstructed simplified hollow carrier is centred at the native proxy site on actual finePCB front. Cavity/latch profiles and which in-board end receives the flex are estimates; no outward anchor normal, pin1, full flex routing or physical insertion/mating granted.'
 add('internal-fpc-reference-31p-housing',body,'#d0d3c5',fbasis,fids,dimensionUncertaintyMm={'outerWidth':.15,'bodyDepth':.15,'height':.1,'siteY':.5,'hiddenCavity':.15},unverifiedMouthFacingInEstimatedModel=[0,-1,0],officialInBoardInsertionAxisUnknown=True)
 add('internal-fpc-reference-31p-latch',latch,'#232a20',fbasis,fids)
 fcontacts=[box([fpc_x+(i-15)*.3-.06,ylo+.4,base+.25],[fpc_x+(i-15)*.3+.06,ylo+1.3,base+.35])for i in range(31)];add('internal-fpc-reference-31p-contact-tips',compound(fcontacts),'#bca05d','31reference tips/.30mm pitch from manufacturer footprint and HDGC familysection; visible simplified tips only, not a claim of traced conductors, exact contact bends or authenticated pinorder.',fids)
 newpairs=[{'a':ka,'b':kb,'intersectionMm3':cad.common(sa,sb)}for(ka,sa),(kb,sb)in itertools.combinations(parts.items(),2)];targets=[('fine-'+str(i),cad.move(s,T))for i,s in enumerate(full)if i>=35 and i not in[267,268]]+[('basic-'+str(i),basic[i])for i in range(1,29)]+[('native-display-module',cad.move(full[0],D))];e=TopExp_Explorer(basic[13],TopAbs_FACE);face=(getattr(TopoDS,'Face_s',None)or TopoDS.Face)(e.Current());gap=reg['carrierRearZRawMm']-reg['fineBoardFrontZRawMm'];targets.append(('estimated-bearing-seat',BRepPrimAPI_MakePrism(face,gp_Vec(0,0,-gap)).Shape()));nativepairs=[]
 for name,s in parts.items():
  b=cad.bounds(s)
  for other,t in targets:
   tb=cad.bounds(t)
   if min(np.minimum(b[1],tb[1])-np.maximum(b[0],tb[0]))<=1e-7:continue
   nativepairs.append({'newPart':name,'nativePart':other,'intersectionMm3':cad.common(s,t)})
 for q in records:
  name=q['name'];p=a.cache_dir/(name+'.brep');assert BRepTools.Write_s(parts[name],str(p));q['derivedBrepFilename']=p.name;q['derivedBrepSha256']=hashlib.sha256(p.read_bytes()).hexdigest()
 path=a.cache_dir/'long-photo-reference-carriers.npz';np.savez_compressed(path,**{k:cad.array(s,True)for k,s in parts.items()});report={'parts':records,'referenceSourcesAreNotSameSkuNativeCad':True,'fpcSourceProxyTopFaceBoundsRawMm':proxy_bounds.tolist(),'fpcProxyNotAnActualGreenConnectorOrPcbThickness':True,'newPartPairs':newpairs,'newPartPositivePairs':[q for q in newpairs if q['intersectionMm3']>1e-6],'nativeCandidatePairs':nativepairs,'nativePositivePairs':[q for q in nativepairs if q['intersectionMm3']>1e-6],'cacheFilename':path.name,'cacheSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'omittedHiddenFlexConductorRoutingRemainsUnknown':True,'allAllowConnectionsFalse':True,'productAssemblyAcceptance':False};write(r/'omitted-carrier-reconstruction-draft.json',report);print('BAT/FPC reference draft',len(parts),'parts;',len(newpairs),'newpairs;',len(report['newPartPositivePairs']),'positive; native',len(report['nativePositivePairs']),'positive. No mating/revision certification.',flush=True)
if __name__=='__main__':main()
