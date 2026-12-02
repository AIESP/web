#!/usr/bin/env python3
"""Exact-SKU photo-visible plain LCD fold and three insulated wire loops.

Only the visible outer shapes are estimated. No hidden cell, conductors,
terminal mating, or polarity are invented. Native board coordinates are fixed.
"""
import argparse,hashlib,importlib.util,json
from pathlib import Path
import numpy as np
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeWire,BRepBuilderAPI_MakeEdge,BRepBuilderAPI_MakeFace
from OCP.BRepOffsetAPI import BRepOffsetAPI_ThruSections,BRepOffsetAPI_MakePipe
from OCP.GeomAPI import GeomAPI_Interpolate
from OCP.collections import HArray1_gp_Pnt as TColgp_HArray1OfPnt
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BndLib import BndLib_Add3dCurve
from OCP.Bnd import Bnd_Box
from OCP.GeomAdaptor import GeomAdaptor_Curve
from OCP.gp import gp_Pnt,gp_Vec,gp_Ax2,gp_Dir,gp_Circ
ap=argparse.ArgumentParser();ap.add_argument('--step',type=Path,required=True);ap.add_argument('--evidence-root',type=Path,required=True);ap.add_argument('--cache-dir',type=Path,required=True);a=ap.parse_args();r=a.evidence_root
assert hashlib.sha256(a.step.read_bytes()).hexdigest()=='cb949ae0e6f94110d19e0ee639a9be9fa79263ba3db514c61191678d02861ad2'
spec=importlib.util.spec_from_file_location('cad',Path(__file__).with_name('lilygo-amoled-lite-native.py'));cad=importlib.util.module_from_spec(spec);spec.loader.exec_module(cad)
native=cad.shapes(a.step);stack=json.loads((r/'front-stack-estimate.json').read_text());M=np.array(stack['sourceToCanonical']);nb=[cad.move(s,M)for s in native];bounds=[cad.bounds(s)for s in nb];shapes={};routes=[];curveboxes={}
# U-shaped visible golden fold at the USB end, independently visible in both
# front/oblique manufacturer photos. Concealed continuation is not fabricated.
z=stack['moduleBackZMm']-.05;yc=-33.4;radius=.85;points=[np.array([-31.3,z]),np.array([yc,z])];tangents=[np.array([-1.,0]),np.array([-1.,0])]
for angle in np.linspace(0,np.pi,37)[1:]:
 points.append(np.array([yc-radius*np.sin(angle),z-radius+radius*np.cos(angle)]));tangents.append(np.array([-np.cos(angle),-np.sin(angle)]))
points.append(np.array([-31.8,z-2*radius]));tangents.append(np.array([1.,0]));loft=BRepOffsetAPI_ThruSections(True,True,1e-7);sections=[]
for p,tan in zip(points,tangents):
 normal=np.array([-tan[1],tan[0]]);poly=BRepBuilderAPI_MakePolygon();vertices=[]
 for x,sign in[(-9.,-1),(9.,-1),(9.,1),(-9.,1)]:
  yz=p+sign*.04*normal;v=[x,float(yz[0]),float(yz[1])];poly.Add(gp_Pnt(*v));vertices.append(v)
 poly.Close();loft.AddWire(poly.Wire());sections.append(vertices)
loft.Build();assert loft.IsDone();shapes['display-photo-observed-plain-gold-fold']=loft.Shape()
plug=json.loads((r/'battery-plug-reconstruction.json').read_text());contacts=np.array(plug['actualContactRawCentresMm']);contacts=contacts@M[:3,:3].T+M[:3,3]
# Source photos establish red/white/black insulation, not terminal ordinal or
# polarity. Route and diameters have explicit uncertainty; no copper core.
for idx,(contact,color)in enumerate(zip(contacts,['red','white','black'])):
 x,y=contact[:2];spread=(idx-1)*1.25;ex=x+spread
 dy=y-contacts[1,1];controls=[[x,y,-5.80],[x,y,-6.50],[x,y,-7.20],[ex,y,-8.20],[ex,y+3.0,-8.40],[ex+1.5,32.5+dy,-8.40],[ex+5.5,40.0+dy,-5.0],[ex+10.0,41.6+dy,-.3],[ex+12.0,38.7+dy,3.9],[ex+11.0,32.6+dy,5.35],[ex+10.0,27.5+dy,5.35]]
 pts=TColgp_HArray1OfPnt(1,len(controls))
 for j,p in enumerate(controls,1):pts.SetValue(j,gp_Pnt(*map(float,p)))
 interp=GeomAPI_Interpolate(pts,False,1e-7);interp.Load(gp_Vec(0,0,-1),gp_Vec(0,-1,0));interp.Perform();assert interp.IsDone();curve=interp.Curve();edge=BRepBuilderAPI_MakeEdge(curve).Edge();spine=BRepBuilderAPI_MakeWire(edge).Wire();circle=gp_Circ(gp_Ax2(gp_Pnt(*controls[0]),gp_Dir(0,0,-1)),.35);profile=BRepBuilderAPI_MakeFace(BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(circle).Edge()).Wire()).Face();pipe=BRepOffsetAPI_MakePipe(spine,profile);pipe.Build();assert pipe.IsDone();name='battery-photo-observed-'+color+'-insulated-wire';shapes[name]=pipe.Shape();samples=[]
 for u in np.linspace(curve.FirstParameter(),curve.LastParameter(),241):
  p=curve.Value(float(u));samples.append([p.X(),p.Y(),p.Z()])
 segments=[];parameters=np.linspace(curve.FirstParameter(),curve.LastParameter(),101);adaptor=GeomAdaptor_Curve(curve)
 for u0,u1 in zip(parameters[:-1],parameters[1:]):
  bb=Bnd_Box();BndLib_Add3dCurve.AddOptimal_s(adaptor,float(u0),float(u1),1e-7,bb);lo=bb.CornerMin();hi=bb.CornerMax();segments.append(np.array([[lo.X(),lo.Y(),lo.Z()],[hi.X(),hi.Y(),hi.Z()]])+np.array([[-.35001]*3,[.35001]*3]))
 curveboxes[name]=segments;routes.append({'part':name,'colorPhotoOnly':color,'nativeContactRawCentreMm':plug['actualContactRawCentresMm'][idx],'terminalOrdinalPolarityUnknown':True,'estimatedControlPointsMm':controls,'estimatedCentrelineSamplesMm':samples,'wireRadiusEstimateMm':.35,'radiusUncertaintyMm':.10,'loopPlacementUncertaintyMm':1.5,'concealedEndIsOpenReferenceNotElectricalConnection':True,'nativeBroadphase':'Exact OCCT curve interval optimal bounds, expanded by full pipe radius plus0.00001mm; no sample-only exclusion.'})
checks=[];arrays={};solidrecords=[]
for name,s in shapes.items():
 print('CHECK',name,flush=True)
 assert BRepCheck_Analyzer(s).IsValid(),name;b=cad.bounds(s);solidrecords.append({'part':name,'boundsMm':b.tolist(),'volumeMm3':cad.volume(s)})
 for i,t in enumerate(nb):
  if not np.all(np.minimum(b[1],bounds[i][1])-np.maximum(b[0],bounds[i][0])>1e-7):continue
  if name in curveboxes and not any(np.all(np.minimum(seg[1],bounds[i][1])-np.maximum(seg[0],bounds[i][0])>1e-7)for seg in curveboxes[name]):continue
  print('CANDIDATE',name,i,flush=True);checks.append({'part':name,'nativeComponent':i,'intersectionMm3':cad.common(s,t)})
 v=cad.array(s,True);tri=v.reshape(-1,3,6);area=np.linalg.norm(np.cross(tri[:,1,:3]-tri[:,0,:3],tri[:,2,:3]-tri[:,0,:3]),axis=1);keep=(area>2e-12)&(np.linalg.norm(tri[:,0,3:],axis=1)>.5);assert area[~keep].sum()<1e-8;arrays[name]=tri[keep].reshape(-1,6)
positive=[q for q in checks if q['intersectionMm3']>1e-6];pairs=[]
for i,(name,s)in enumerate(shapes.items()):
 for other,t in list(shapes.items())[i+1:]:pairs.append({'parts':[name,other],'intersectionMm3':cad.common(s,t)})
badpairs=[q for q in pairs if q['intersectionMm3']>1e-6]
record={'sourceIds':['bar-stage22-native-cad','lilygo-t-display-bar-official-photo-0','lilygo-t-display-bar-official-photo-1'],'basis':'Manufacturer same-SKU front/back and oblique photographs show three insulated wire loops and a plain golden bottom LCD fold absent from board-native CAD. Shapes only; no unseen cell geometry, hidden conductor paths, electrical ordinal, polarity or mating certification.','sourceToCanonical':M.tolist(),'plainFoldWidthEstimateMm':18.,'foldWidthUncertaintyMm':1.,'foldThicknessEstimateMm':.08,'foldThicknessUncertaintyMm':.03,'foldSagittalSectionsMm':sections,'concealedFoldContinuationUnknown':True,'wireRoutes':routes,'solids':solidrecords,'nativeCandidatePairs':checks,'nativePositivePairs':positive,'derivedPairs':pairs,'derivedPositivePairs':badpairs,'allNativeGeometryUnchanged':True,'looseWireExtentNotForcedTo15mmBody':True,'newToOtherDerivedPartsChecksPending':True,'freshPipeLoftTriangleByteIdentityNotClaimed':True}
if positive or badpairs:
 record['rejectedBeforeFreeze']=True;(r/'negative-visible-flex-wire-interferences.json').write_text(json.dumps(record,indent=2)+'\n');raise AssertionError((positive,badpairs))
p=a.cache_dir/'bar-visible-flex-wires.npz';np.savez_compressed(p,**arrays);record.update(derivedCacheFilename=p.name,derivedCacheSha256=hashlib.sha256(p.read_bytes()).hexdigest());(r/'visible-flex-wire-reconstruction.json').write_text(json.dumps(record,indent=2)+'\n');print('VISIBLE fold+3wires native candidates',len(checks),'positive0; pairs',len(pairs),'positive0; hidden cell/route unknown')
