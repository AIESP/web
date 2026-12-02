#!/usr/bin/env python3
"""Bake own U234 sensor-package observations from linked package figures and own top photo."""
import argparse,json,hashlib,math
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import box,Point,Polygon
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--captures',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();source=a.captures/'u234-photo-6.jpg';im=Image.open(source).convert('RGB');parts=[];textures=[];buf=[];sources=['u234-photo-6-recheck-20261202','u234-dimensions-pdf-recheck-20261202']
def rounded(w,h,r,cx,cy):return box(cx-w/2+r,cy-h/2+r,cx+w/2-r,cy+h/2-r).buffer(r,quad_segs=24)
def solid(poly,lo,hi):
 q=trimesh.creation.extrude_polygon(poly,height=hi-lo,engine='earcut');q.apply_translation([0,0,lo]);assert q.is_watertight;return q
def add(name,mesh,color,refs,notes,texture=None):
 arr=np.c_[mesh.triangles.reshape(-1,3),np.repeat(mesh.face_normals,3,axis=0)].astype('<f4');part={'name':name,'role':'sensor'if'package'in name else'component','color':color,'byteOffset':sum(map(len,buf)),'vertexCount':len(arr),'boundsMm':mesh.bounds.tolist(),'basis':'image-measurement','sourceIds':refs,'allowConnections':False,'notes':notes}
 if texture:part['texture']=texture
 parts.append(part);buf.append(arr.tobytes());return part
def photo(file,crop,bounds,z):
 out=a.out/file;im.crop(crop).save(out,lossless=True,exact=True);assert np.array_equal(np.asarray(Image.open(out).convert('RGB')),np.asarray(im.crop(crop)));textures.append({'file':file,'sourceId':'u234-photo-6-recheck-20261202','sourceArchiveName':source.name,'sourceSha256':sha(source),'sourceCropPixels':crop,'physicalBoundsXyMm':bounds,'surfaceZmm':z,'outputSha256':sha(out),'method':'Original own top-photo RGB projected only onto corresponding source-defined native flat surface. Package placement/crop registration authored±.4mm, absolute assemblyZ±1mm; neither is manufacturer assembly tolerance.'});return{'file':file,'projection':'xy','side':'front','boundsMm':bounds,'mode':'decal','zPlanesMm':[z],'zToleranceMm':.0001,'minNormalZ':.99}
zbase=13.4;cx=-1.7;cy=0
spaBase=rounded(2.5,2,.04,cx,cy);spaLid=rounded(2.22,1.72,.25,cx,cy);hole=Point(cx+.425,cy-.175).buffer(.15,quad_segs=32);assert spaLid.contains(hole)
add('env-spa06-visible-base',solid(spaBase,zbase,zbase+.05),'#30332f',sources+['u234-linked-spa06-datasheet-recheck-20261202'],'SPA06 footprint2.5x2, overallheight.95 from linked figure35. This visible black base portion.05mm is authored split, not measured leadframe or internal MEMS.')
tex=photo('observed-spa06-metal-top.webp',[711,774,781,831],[cx-1.11,-.86,cx+1.11,.86],zbase+.95)
add('env-visible-package-left',solid(spaLid.difference(hole),zbase+.05,zbase+.95),'#b4b9b3',sources+['u234-linked-spa06-datasheet-recheck-20261202'],'Own left SPA06 metalcap2.22x1.72 R.25, package2.5x2x.95. Ø.3 vent is from packagefigure rotatedZ180, centre(+.425,-.175) relativepackage, agrees with own top roundvent lower-right. Vent wall/cap lowerdepth authored envelope, not hiddenMEMS.',tex)
cx=1.45;ahtBase=rounded(3,3,.04,cx,0);ahtLid=rounded(2.8,2.8,.18,cx,0)
# Own AHT20 top is packagefigure rotatedZ+90: .4-wide1.1-long capsule alongY, centreX-.7.
vent=box(cx-.7-.2,-.35,cx-.7+.2,.35).union(Point(cx-.7,-.35).buffer(.2,quad_segs=32)).union(Point(cx-.7,.35).buffer(.2,quad_segs=32));assert ahtLid.contains(vent)
add('env-aht20-visible-base',solid(ahtBase,zbase,zbase+.1),'#30332f',sources+['u234-linked-aht20-datasheet-en-recheck-20261202'],'AHT20 footprint3x3, overallheight1.0; visible base portion.1mm and cap split authored from package figure, hidden leadframe/PCB attachment not inferred.')
tex=photo('observed-aht20-metal-top.webp',[801,755,891,847],[cx-1.4,-1.4,cx+1.4,1.4],zbase+1)
add('env-visible-package-right',solid(ahtLid.difference(vent),zbase+.1,zbase+1),'#aab1aa',sources+['u234-linked-aht20-datasheet-en-recheck-20261202'],'Own right AHT20 lid2.8x2.8, total3x3x1. Sourcefigure1 top vent1.1x.4 rotatedZ+90 aligns own photo verticalvent onleft. No generated printedcode: sourceoriginalRGB only. Capsule floor is authored visibleblackbase, not certified sensingMEMS.',tex)
# Keep the actual observed PCB/trace fragments between packages as an anonymous plane;
# do not extrapolate a new full hidden board or move existing UNKNOWNmaincarrier.
window=rounded(6.8,4.8,.4,0,0);foot=window.difference(spaBase.union(ahtBase));mesh=solid(foot,zbase-.001,zbase);mesh=trimesh.Trimesh(vertices=mesh.vertices,faces=mesh.faces[mesh.face_normals[:,2]>.99],process=False)
tex=photo('observed-sensor-window-floor.webp',[689,719,908,873],[-3.4,-2.4,3.4,2.4],zbase)
add('env-observed-sensor-window-floor',mesh,'#292e29',sources,'Own visible dark PCB/trace fragment within6.8x4.8 opening, excluding both realpackagefootprints. PlaneZ13.4±1mm authored from source recess, no hidden board continuation/layout/secondCPU/routing claim.',tex)
raw=b''.join(buf);(a.out/'sensors-and-visible-floor.bin').write_bytes(raw)
check={'itemId':'m5stack-chain-env-u234','kind':'OFFLINE_SOURCE_BAKE_WIP_NOT_BROWSER_ACCEPTED','parts':parts,'textures':textures,'binarySha256':sha(a.out/'sensors-and-visible-floor.bin'),'bytes':len(raw),'sourcePhotoSha256':sha(source),'sourceIds':sources,'packageFrameEvidence':[{'part':'env-visible-package-left','package':'SPA06-003','nominalFootprintHeightMm':[2.5,2,.95],'metalLidMm':[2.22,1.72],'ventDiameterMm':.3,'orientationFromOwnPhoto':'Roundvent lower-right andcodeleft supports sourcepackagefigureZ180.'},{'part':'env-visible-package-right','package':'AHT20','nominalFootprintHeightMm':[3,3,1],'metalLidMm':[2.8,2.8],'ventLengthWidthMm':[1.1,.4],'orientationFromOwnPhoto':'PrintedAHT20 baselinevertical andcapsulealongY onleft support sourcefigureZ+90.'}],'centresXYmm':[[-1.7,0],[1.45,0]],'packageGapMm':.4,'whiteWindowMm':[6.8,4.8],'absoluteBaseZmm':zbase,'authoredRegistrationUncertaintyMm':{'xy':.4,'absoluteAssemblyZ':1,'baseLidSplit':'unmeasured authored envelopes; datasheet package totalheight retained'},'sourceNativeShellsTrimmed':False,'sourceMouthsOrNormalsChanged':False,'runtimePermissionsAdded':False,'limits':['Target ownCAD printable shells contain no sensorpackageCAD; newbodies sourcebound to exact linkedpackage dimensions and ownimage.','SourceRGB projection includes photographic lighting and batchmarkings as observations, not guest output.','Dark vent floors/observedtrace plane do not model hidden MEMS, internalcomponents, boardlayer/mount or calibrated sensing.','Sourcefigure baseextent andlidheight/totals checked, absoluteinstalleddepth unmeasured. Actual renderer/sourcefit/inspection/rebuild/KB stillpending.']};(a.out/'sensor-source-bake-check.json').write_text(json.dumps(check,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'parts':len(parts),'vertices':sum(x['vertexCount']for x in parts),'bytes':len(raw),'sha256':check['binarySha256']}))
