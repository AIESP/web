#!/usr/bin/env python3
"""Actual35keyface glyph atlas and only printedtrim/logo ink; no flatkeyboardphoto."""
import argparse,base64,hashlib,io,json
from pathlib import Path
import numpy as np
from PIL import Image
from shapely import contains_xy
from shapely.geometry import Polygon
from shapely.ops import unary_union
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;d=r/'draft-payload/web/platform/assets/lilygo-t-deck';m=json.loads((d/'model.json').read_text());reg=json.loads((r/'source-photo-registration.json').read_text());caps=json.loads((r/'source-35-physical-keycaps.json').read_text())['caps'];source=r/'sources/reference-t-deck-1.jpg';image=np.array(Image.open(source).convert('RGB'));bounds=[-34.2,-50.3,33.1,.4];lo=np.array(bounds[:2]);hi=np.array(bounds[2:]);w,h=np.ceil((hi-lo)*22).astype(int);U,V=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h);X=lo[0]+U*(hi[0]-lo[0]);Y=hi[1]-V*(hi[1]-lo[1]);H=np.array(reg['front']['assemblyToPhotoHomography']);q=np.stack([X,Y,np.ones_like(X)],-1)@H.T;px=q[:,:,0]/q[:,:,2];py=q[:,:,1]/q[:,:,2];ix=np.clip(np.rint(px).astype(int),0,image.shape[1]-1);iy=np.clip(np.rint(py).astype(int),0,image.shape[0]-1);rgb=image[iy,ix];mask=contains_xy(unary_union([Polygon(q['actualAssemblyPolygonXYMm'])for q in caps]),X,Y);glyph=np.dstack([rgb,np.rint(mask*255).astype(np.uint8)]);records=[]
def save(name,rgba):
 out=io.BytesIO();Image.fromarray(rgba).save(out,format='PNG');p=d/name;p.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><image width="{w}" height="{h}" href="data:image/png;base64,{base64.b64encode(out.getvalue()).decode()}"/></svg>');m['artifacts'][name]=hashlib.sha256(p.read_bytes()).hexdigest();return p
p=save('observed-thirty-five-key-glyphs.svg',glyph)
for q in caps:
 part=next(x for x in m['parts']if x['name']==q['part']);part['texture']={'file':p.name,'projection':'xy','side':'front','mode':'decal','boundsMm':bounds,'zPlanesMm':[6.5],'zToleranceMm':.00001,'minNormalZ':.99}
records.append({'file':p.name,'sha256':m['artifacts'][p.name],'bytes':p.stat().st_size,'sourceIds':['photo-9bfa157f998f'],'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'parts':[q['part']for q in caps],'rgbOnlyInsideActual35RaisedCapOutlines':True,'otherComponentsAndStaticScreenNotFlattened':True,'fullKeyboardBackdropNotUsed':True,'actualPixelRectsAnd3DPolyIn':'source-35-physical-keycaps.json'})
regions=[[94,547,242,619],[310,546,455,621],[115,809,439,847]];printed=np.zeros_like(mask)
for xa,ya,xb,yb in regions:printed|=(px>=xa)&(px<=xb)&(py>=ya)&(py<=yb)
lum=rgb.astype(float)@np.array([.2126,.7152,.0722]);alpha=np.clip((lum-100)/120,0,1);alpha[(rgb.max(2).astype(int)-rgb.min(2).astype(int))>70]=0;alpha[~printed]=0;ink=np.zeros((h,w,4),np.uint8);ink[:,:,:3]=[210,214,204];ink[:,:,3]=np.rint(alpha*255);p=save('observed-front-printed-trim-and-logo.svg',ink)
for name,z in[('trackball-photo-clear-trim',6.5),('keyboard-source-derived-lower-keymat',5.85)]:
 part=next(q for q in m['parts']if q['name']==name);part['texture']={'file':p.name,'projection':'xy','side':'front','mode':'decal','boundsMm':bounds,'zPlanesMm':[z],'zToleranceMm':.00001,'minNormalZ':.99}
records.append({'file':p.name,'sha256':m['artifacts'][p.name],'bytes':p.stat().st_size,'sourceIds':['photo-9bfa157f998f'],'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'actualPrintedPhotoRoisPx':regions,'onlyLightPrintedArrowsAndLogo':True,'ballMetalAndMountNotCopiedAsPlanarInk':True,'rgbKeysAndGamePixelsNotIncluded':True,'retainedPixels':int((ink[:,:,3]>0).sum())});m['textures']=[{'file':q['file'],'sourceId':'photo-9bfa157f998f','sourceFile':'reference-t-deck-1.jpg','method':'Observed35ownraisedkeyfaces or onlyactualwhiteprintedtrim/logo; rectifiedfromindependentLCDframe, no fullkeyboard/staticgamephotocover'}for q in records];(d/'model.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');(r/'source-front-surface-glyphs.json').write_text(json.dumps({'records':records,'geometryUnchanged':True,'actual35IndependentPhysicalCaps':True,'noPrintedFullKeyboardFacade':True,'actualRaisedHeightEstimatedNotIndustrialKeyMechanism':True},indent=2)+'\n');print('Deck own35keyface RGB atlas + actualwhitearrow/logo printing; no wholekeyboard/gamephoto projection')
