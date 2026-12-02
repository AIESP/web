#!/usr/bin/env python3
"""Only observed bare-expander white ink, never flatten components into a PCB photo."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;reg=json.loads((r/'source-photo-registration.json').read_text());sc=reg['pixelsPerMm'];im=np.array(Image.open(r/'sources/lilygo-t-display-keyboard-official-photo-2.jpg').convert('RGB'));mask=(im.min(2)>145)&(np.ptp(im.astype(float),axis=2)<60);yy,xx=np.mgrid[:1000,:1000];mask&=(xx>68)&(xx<471)&(yy>122)&(yy<326);mask&=~((xx>350)&(yy>147)&(yy<288));mask&=~((xx>108)&(xx<360)&(((yy>113)&(yy<141))|((yy>297)&(yy<326))))
for y in[127,150,290,310]:
 for x in np.linspace(123,345,12):mask&=(xx-x)**2+(yy-y)**2>(1.05*sc)**2
paths=[];world=lambda x,y:((x-234.4)/sc-4.73110015,-((218.5-y)/sc+39.88))
for y in range(123,326):
 xs=np.where(mask[y])[0]
 if not len(xs):continue
 splits=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
 for row in splits:
  x0,sy=world(row[0]-.5,y-.5);width=len(row)/sc;h=1/sc;paths.append(f'M{x0:.6f},{sy:.6f}h{width:.6f}v{h:.6f}h{-width:.6f}z')
data=('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="2200" viewBox="-29.75 -55 59.5 110"><path fill="#d6dbd5" d="'+''.join(paths)+'"/></svg>\n').encode();name='keyboard-expander-observed-white-ink.svg';(r/'sources'/name).write_bytes(data);record={'file':name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'part':'keyboard-expander-source-outline','sourceId':'lilygo-t-display-keyboard-official-photo-2','boundsMm':[-29.75,-55,29.75,55],'zPlaneMm':-6.9,'threshold':{'minRGB':145,'maxChannelRange':60},'sourcePixels':int(mask.sum()),'binaryWhiteInkOnlyNotWholePcbOrComponentPhoto':True,'actual48HoleAnnuliAndObservedSocketTfFootprintsExcluded':True,'hiddenTracesInnerLayersAndUnpopulatedCopperNotInvented':True};(r/'observed-pcb-white-ink.json').write_text(json.dumps(record,indent=2)+'\n');print('Observed whitePCBink',record['sourcePixels'],'pixels',len(data),'bytes')
