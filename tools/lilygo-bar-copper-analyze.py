#!/usr/bin/env python3
"""Fixed physical annulus ROIs in paired actual GPU rasters, no image editing."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;rows=json.loads((r/'browser/copper-gpu.json').read_text())['records'];assert len(rows)==30;yy,xx=np.mgrid[:800,:1000];out=[]
def gold(im):
 x=im.astype(float);return(x[:,:,0]>70)&(x[:,:,1]>55)&(x[:,:,0]>1.05*x[:,:,1])&(x[:,:,2]<.8*x[:,:,1])
for pose,ids in[('pad-middle',[6,7,8]),('pad-square-end',[1]),('usb-control',[])]:
 b=[x for x in rows if x['variant']=='before'and x['pose']==pose];c=[x for x in rows if x['variant']=='after'and x['pose']==pose];assert len(b)==len(c)==5
 for x,y in zip(b,c):
  assert x['camera']==y['camera']and x['rootMatrix']==y['rootMatrix']and x['geometrySha256']==y['geometrySha256']and x['factorySha256']==y['factorySha256']and x['catalogSha256']==y['catalogSha256'];assert x['allNativeAndDerivedPartsVisible']and y['allNativeAndDerivedPartsVisible']
 bi=np.stack([np.array(Image.open(x['screenshot']).convert('RGB'))for x in b]);ci=np.stack([np.array(Image.open(x['screenshot']).convert('RGB'))for x in c]);bg=np.stack([gold(x)for x in bi]);cg=np.stack([gold(x)for x in ci]);changed=np.any(bi[0]!=ci[0],axis=2);regions=[]
 for id in ids:
  q=next(x for x in b[0]['projectedBackDrills']if x['id']==id);x,y=q['centrePixels'];rx,ry=q['outerRadiusPixels'];radius=((xx-x)/rx)**2+((yy-y)/ry)**2;roi=(radius>.65**2)&(radius<.95**2);hole=(xx-x)**2+(yy-y)**2<(min(q['drillRadiusPixels'])*.45)**2;assert roi.sum()>20 and hole.sum()>10
  before=int(((bg.any(0)!=bg.all(0))&roi).sum());after=int(((cg.any(0)!=cg.all(0))&roi).sum());hc=int((changed&hole).sum());assert hc==0;regions.append({'sourceRowOrder':id,'nativePhysicalProfile':q['sourcePadShape'],'projectedCentrePixels':[x,y],'roiOuterRadiusPixels':[rx,ry],'annulusNormalizedRadialBounds':[.65,.95],'beforeGoldPixelsPerFrame':[int((im&roi).sum())for im in bg],'afterGoldPixelsPerFrame':[int((im&roi).sum())for im in cg],'beforeUnstableOwnershipPixels':before,'afterUnstableOwnershipPixels':after,'holeCentrePixels':int(hole.sum()),'holeCentreBeforeAfterChangedPixels':hc})
 control=None
 if pose=='usb-control':
  disk=(xx-500)**2+(yy-400)**2<10**2;control={'targetCentreDiskPixels':int(disk.sum()),'beforeAfterChangedPixels':int((changed&disk).sum())};assert control['beforeAfterChangedPixels']==0
 out.append({'pose':pose,'pairedCameraRootGeometryFactoryCatalogExact':True,'annuli':regions,'sourceUsbControl':control})
before=sum(p['beforeUnstableOwnershipPixels']for q in out for p in q['annuli']);after=sum(p['afterUnstableOwnershipPixels']for q in out for p in q['annuli']);assert before>after;result={'pairedRealWebGlFrames':30,'actualDepthBits':rows[0]['depthBits'],'factorySha256':rows[0]['factorySha256'],'sameFactoryBothVariants':True,'modelBeforeSha256':rows[0]['modelSha256'],'modelAfterSha256':next(x['modelSha256']for x in rows if x['variant']=='after'),'geometrySha256':rows[0]['geometrySha256'],'sumFixedAnnulusBeforeUnstableOwnershipPixels':before,'sumFixedAnnulusAfterUnstableOwnershipPixels':after,'poses':out,'imageHashes':[{'file':x['screenshot'],'sha256':hashlib.sha256(Path(x['screenshot']).read_bytes()).hexdigest()}for x in rows],'goldThreshold':'R>70,G>55,R>1.05G,B<0.8G, identical fixed thresholds/physical annulus regions before/after','limits':['Local gold pixel surface ownership under paired subpixel jitter on this GPU; not universal flicker, colour or manufacturing calibration.','No raster resampling or hidden source meshes. Native13drills/twocopperplanes and all source surface locations are independently checked.']};(r/'copper-gpu-analysis.json').write_text(json.dumps(result,indent=2)+'\n');print('GPU native13P fixedROI unstable',before,'->',after,'all4holecentres0change, USBcontrol0change')
