#!/usr/bin/env python3
"""Only observed PCB markings and actual radio cover face; no whole-board or firmware photograph."""
import argparse,base64,hashlib,io,json
from pathlib import Path
import numpy as np
from PIL import Image
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;reg=json.loads((r/'source-photo-native-registration.json').read_text());frontH=np.array(reg['nativeXYToPhotoHomography'])@np.diag([-1,-1,1]);native=-np.array(reg['fourNativeHoleXYMm']);rearPix=np.array([[788.,164.],[554.,163.],[791.,937.],[556.,937.]])
def homography(p,q):
 A=[];b=[]
 for(x,y),(u,v)in zip(p,q):A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);b.extend([u,v])
 return np.r_[np.linalg.solve(A,b),1].reshape(3,3)
rearH=homography(native,rearPix);radio_measure={}
for name,pixels in [('base',[[257,741],[392,741],[392,877],[257,877]]),('cover',[[270,751],[380,751],[380,869],[270,869]])]:
 q=np.c_[pixels,np.ones(4)]@np.linalg.inv(frontH).T;world=q[:,:2]/q[:,2:];radio_measure[name]={'photoCornersPx':pixels,'assemblyBoundsMm':np.r_[world.min(0),world.max(0)].tolist()}
(r/'radio-photo-face-measurements.json').write_text(json.dumps({'parts':radio_measure,'sourcePhotoSha256':reg['photoSha256'],'frontWorldToPhotoHomography':frontH.tolist(),'pixelSelectionUncertaintyPx':1.5,'heightStillEstimated':True},indent=2)+'\n')
uart_pixels=np.array([[765.,860.],[805.,860.],[805.,913.],[765.,913.]]);up=np.c_[uart_pixels,np.ones(4)]@np.linalg.inv(rearH).T;uxy=up[:,:2]/up[:,2:];ur=np.linalg.inv(rearH)@np.array([805.,886.5,1.]);uart={'sourcePhotoSha256':reg['photoSha256'],'sourcePixelCorners':uart_pixels.tolist(),'worldBoundsMm':np.r_[uxy.min(0),uxy.max(0)].tolist(),'observedMouthEdgePixel':[805,886.5],'observedMouthEdgeWorldXYMm':(ur[:2]/ur[2]).tolist(),'sourceRegistration':'Independent four rear native mount points; no fit to new screws or hidden connector.','pixelUncertaintyPx':1.5,'hiddenHeightCavityPitchAndVendorStillUnknown':True};(r/'uart-photo-footprint-measurements.json').write_text(json.dumps(uart,indent=2)+'\n')
image=np.array(Image.open(r/'sources/lilygo-t-beam-supreme-official-photo-0.jpg').convert('RGB'));records=[]
for part,bounds,plane,H,side,roi,inkOnly in [('pcb-base-source-outer-shape',[-16.5,-50.82,16.5,50],-.6,rearH,'back',[621.,293.,720.,820.],True),('core-pcb-source-outline-draft',[-2.25,-14.4,10.,5.25],8.25,frontH,'front',None,False),('core-photo-radio-cover',radio_measure['cover']['assemblyBoundsMm'],9.75,frontH,'front',None,False)]:
 lo=np.array(bounds[:2]);hi=np.array(bounds[2:]);scale=40.;w,h=np.ceil((hi-lo)*scale).astype(int);u=(np.arange(w)+.5)/w;v=(np.arange(h)+.5)/h;U,V=np.meshgrid(u,v);X=(hi[0]-U*(hi[0]-lo[0]))if side=='back'else(lo[0]+U*(hi[0]-lo[0]));Y=hi[1]-V*(hi[1]-lo[1]);p=np.stack([X,Y,np.ones_like(X)],-1)@H.T;px=p[:,:,0]/p[:,:,2];py=p[:,:,1]/p[:,:,2];ix=np.clip(np.rint(px).astype(int),0,image.shape[1]-1);iy=np.clip(np.rint(py).astype(int),0,image.shape[0]-1);rgb=image[iy,ix];out=np.empty((h,w,4),np.uint8)
 if inkOnly:
  lum=rgb.astype(float)@np.array([.2126,.7152,.0722]);alpha=np.clip((lum-75)/120,0,1);alpha[(px<roi[0])|(px>roi[2])|(py<roi[1])|(py>roi[3])]=0;out[:,:,:3]=[199,207,192];out[:,:,3]=np.rint(alpha*255);paper=(px>=654)&(px<=710)&(py>=390)&(py<=760);out[paper,:3]=rgb[paper];out[paper,3]=255
 else:
  out[:,:,:3]=rgb;out[:,:,3]=255;out[(X<lo[0]+.25)|(X>hi[0]-.25)|(Y<lo[1]+.25)|(Y>hi[1]-.25),3]=0
 stream=io.BytesIO();Image.fromarray(out).save(stream,format='PNG');png=stream.getvalue();svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><image width="{w}" height="{h}" href="data:image/png;base64,{base64.b64encode(png).decode()}"/></svg>';name=part+'-observed-marking.svg';path=r/'sources'/name;path.write_text(svg);records.append({'part':part,'file':name,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'bytes':path.stat().st_size,'boundsMm':bounds,'zPlaneMm':plane,'side':side,'sourceIds':['lilygo-t-beam-supreme-official-photo-0'],'sourcePhotoSha256':reg['photoSha256'],'worldXYToSourcePhotoHomography':H.tolist(),'sourceRoiPx':roi,'inkOnly':inkOnly,'onlyActualCarrierFaceNotFullBoardPhoto':True,'sourceRegistrationUncertaintyMm':.4,'colorLightingAndProjectionNotCalibrated':True,'rearFlatPrintedPatchRgbPreservedInsidePx':([654,390,710,760]if inkOnly else None),'noGuestFramebufferSourcePixelsUsed':True})
(r/'observed-surface-markings.json').write_text(json.dumps({'records':records,'backFourWorldMountPointsMm':native.tolist(),'backFourPhotoMountPointsPx':rearPix.tolist(),'wholeCircuitBoardPhotoFlattened':False,'onlyRearPrintCorePcbMarkingAndActualRadioMetalFace':True,'mainLogoIsPcbPrintNotInventedMetalCover':True,'unknownHiddenLayersNotInferred':True},indent=2)+'\n');print('Observed source markings',[(q['part'],q['bytes'])for q in records],flush=True)
