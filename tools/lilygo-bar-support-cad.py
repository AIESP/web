#!/usr/bin/env python3
"""Four photo-observed mounts, native-hole positions and explicit support estimates."""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepPrimAPI import BRepPrimAPI_MakeCylinder,BRepPrimAPI_MakeBox
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut,BRepAlgoAPI_Fuse
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.gp import gp_Pnt,gp_Ax2,gp_Dir
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2';spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad);native=cad.shapes(a.step);preview=json.loads((r/'front-stack-estimate.json').read_text());M=np.array(preview['sourceToCanonical']);nb=[cad.move(s,M)for s in native];bounds=[cad.bounds(s)for s in nb];moduleback=float(preview['moduleBackZMm']);top=moduleback-.25;shafttop=moduleback-.10;pcbback=float(bounds[0][0,2]);assert abs(bounds[0][1,2])<1e-7;faces=json.loads((r/'native-support-port-faces.json').read_text())['faces'];specs=[('top-left',11.521,.205,.55,1.15,.48),('top-right',11.521,19.905,.55,1.15,.48),('bottom-left',56.027,1.651,.95,1.4,.85),('bottom-right',56.027,18.458,.95,1.4,.85)];shapes={};records=[]
def cut(s,t):
 op=BRepAlgoAPI_Cut(s,t);op.Build();assert op.IsDone();return op.Shape()
for name,rawx,rawy,drill,outer,shaftR in specs:
 source=next(q for q in faces if q['sourceComponent']==0 and abs(q.get('radiusMm',0)-drill)<1e-6 and np.linalg.norm(np.array(q['axisPointRawMm'][:2])-[rawx,rawy])<1e-5);p=M @ np.array([rawx,rawy,0,1]);x,y=p[:2];post=cut(BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,0),gp_Dir(0,0,1)),outer,top).Shape(),BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,-.001),gp_Dir(0,0,1)),drill+.03,top+.002).Shape());head=BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,pcbback-.45),gp_Dir(0,0,1)),outer,.45).Shape();cross=[]
 for width,height in[(.24,outer*1.5),(outer*1.5,.24)]:cross.append(BRepPrimAPI_MakeBox(gp_Pnt(x-width/2,y-height/2,pcbback-.451),width,height,.181).Shape())
 for tool in cross:head=cut(head,tool)
 shaft=BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,pcbback),gp_Dir(0,0,1)),shaftR,shafttop-pcbback).Shape();op=BRepAlgoAPI_Fuse(head,shaft);op.Build();assert op.IsDone();screw=op.Shape();shapes['support-post-'+name]=post;shapes['mount-screw-'+name]=screw;records.append({'mount':name,'sourcePcbCylinderFace':source['face'],'sourceRawCentreMm':[rawx,rawy],'nativeDrillRadiusMm':drill,'canonicalCentreMm':[float(x),float(y)],'postOuterRadiusEstimateMm':outer,'postBoreRadiusEstimateMm':drill+.03,'shaftRadiusEstimateMm':shaftR,'headHeightEstimateMm':.45,'crossSlotWidthEstimateMm':.24,'componentProfileUncertaintyMm':.15,'nativePcbFrontContactZMm':0.,'nativePcbBackHeadContactZMm':pcbback,'estimatedModuleBackContactZMm':moduleback,'postTopBracketUndersideZMm':top,'shaftTopEstimateMm':shafttop,'photoCountBasis':'Four actual visible sourcephoto screw heads at upper/lower paired mounts, not inferred from all native holes; other two native .55holes not populated speculatively.','threadTypeAndOemPostGeometryUnknown':True})
# Photo-visible side bracket walls and flange/bosses. Dimensions remain estimates;
# source-native switch envelopes define actual open side windows, not camera tricks.
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
railrecords=[]
def fuse(s,t):
 op=BRepAlgoAPI_Fuse(s,t);op.Build();assert op.IsDone();return op.Shape()
for side,sign in[('left',-1),('right',1)]:
 xlo,xhi=(-11.55,-11.20)if sign<0 else(11.20,11.55);rail=BRepPrimAPI_MakeBox(gp_Pnt(xlo,-29,pcbback),xhi-xlo,58,moduleback-pcbback).Shape();fxlo,fxhi=(-11.55,-9.)if sign<0 else(9.,11.55);flange=BRepPrimAPI_MakeBox(gp_Pnt(fxlo,-29,top),fxhi-fxlo,58,.25).Shape();rail=fuse(rail,flange);owned=[q for q in records if q['mount'].endswith(side)]
 for rec in owned:
  x,y=rec['canonicalCentreMm'];radius=rec['postOuterRadiusEstimateMm'];boss=BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,top),gp_Dir(0,0,1)),radius,.25).Shape();bridgeXlo,bridgeXhi=(x,11.55)if sign>0 else(-11.55,x);bridge=BRepPrimAPI_MakeBox(gp_Pnt(bridgeXlo,y-radius,top),bridgeXhi-bridgeXlo,radius*2,.25).Shape();rail=fuse(fuse(rail,boss),bridge);hole=BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,top-.001),gp_Dir(0,0,1)),rec['postBoreRadiusEstimateMm'],.252).Shape();rail=cut(rail,hole)
 windows=[]
 for i in[1,122,123,124]:
  sb=bounds[i]
  if (sb[0,0]+sb[1,0])*sign<=0:continue
  lo=sb[0]-.15;size=sb[1]-sb[0]+.3;tool=BRepPrimAPI_MakeBox(gp_Pnt(*lo.tolist()),*size.tolist()).Shape();oldvolume=cad.volume(rail);rail=cut(rail,tool);windows.append({'nativeSwitchComponent':i,'sourceBoundsCanonicalMm':sb.tolist(),'toolBoundsCanonicalMm':[lo.tolist(),(lo+size).tolist()],'clearanceEstimateMm':.15,'removedVolumeMm3':oldvolume-cad.volume(rail)})
 shapes['observed-support-bracket-'+side]=rail;railrecords.append({'part':'observed-support-bracket-'+side,'nominalWallBoundsCanonicalMm':[[xlo,-29,pcbback],[xhi,29,moduleback]],'estimatedWallThicknessMm':.35,'estimatedFlangeThicknessMm':.25,'bossesAtActualFourNativeMountPositions':True,'nativeButtonWindows':windows,'sourceProfileNotManufacturerMechanicalDrawing':True,'materialClearBrightPhotoAppearanceNotCertifiedPolymer':True})
checks=[]
for name,s in shapes.items():
 assert BRepCheck_Analyzer(s).IsValid();b=cad.bounds(s)
 for i,t in enumerate(nb):
  if not np.all(np.minimum(b[1],bounds[i][1])-np.maximum(b[0],bounds[i][0])>1e-7):continue
  volume=cad.common(s,t);checks.append({'derivedPart':name,'nativeComponent':i,'intersectionMm3':volume})
positive=[q for q in checks if q['intersectionMm3']>1e-6]
if positive:
 (r/'negative-mount-interferences.json').write_text(json.dumps({'records':records,'positivePairs':positive,'retainedAllNativeGeometry':True,'rejectedBeforeFreeze':True},indent=2)+'\n');raise AssertionError(positive)
pairs=[]
for i,(name,s)in enumerate(shapes.items()):
 for other,t in list(shapes.items())[i+1:]:
  b=cad.bounds(s);tb=cad.bounds(t);volume=cad.common(s,t)if np.all(np.minimum(b[1],tb[1])-np.maximum(b[0],tb[0])>1e-7)else 0.;pairs.append({'parts':[name,other],'intersectionMm3':volume});assert volume<1e-6
arrays={}
for name,s in shapes.items():
 v=cad.array(s,True);tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);valid=(area>2e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5);assert area[~valid].sum()<1e-8;arrays[name]=tri[valid].reshape(-1,6)
cache=a.cache_dir/'bar-supports-derived.npz';np.savez_compressed(cache,**arrays);(r/'supports-reconstruction.json').write_text(json.dumps({'sourceIds':['bar-stage22-native-cad','lilygo-t-display-bar-official-photo-0','lilygo-t-display-bar-official-photo-1','bar-stage22-dwg-top','bar-stage22-dwg-bottom'],'fourObservedMounts':records,'observedSideBrackets':railrecords,'nativeCandidatePairs':checks,'nativePositivePairs':[],'allDerivedMountPairs':pairs,'allNativePcbComponentCoordinatesUnchanged':True,'exactStockScrewThreadAndHiddenPostProfileNotCertified':True,'freshBooleanMeshByteIdentityNotClaimed':True,'derivedCacheFilename':cache.name,'derivedCacheSha256':hashlib.sha256(cache.read_bytes()).hexdigest(),'actualBracketPhotoDerived':True,'actualBatteryHarnessAndLcdFlexStillPending':True},indent=2)+'\n');print('MOUNTS native candidates',len(checks),'0positive, derived',len(pairs),'pairs0positive; four realphotopositions, hiddenprofileestimated')
