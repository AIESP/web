#!/usr/bin/env python3
"""Independent photo coordinate measurements; no native geometry deformation."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label,center_of_mass
ap=argparse.ArgumentParser();ap.add_argument('--evidence-root',type=Path,required=True);a=ap.parse_args();r=a.evidence_root;im=np.array(Image.open(r/'sources/lilygo-t-display-keyboard-official-photo-2.jpg').convert('RGB'));crop=im[116:320,640:895];mask=(crop.min(2)>155);labs,n=label(mask);points=[]
for i in range(1,n+1):
 yy,xx=np.where(labs==i);area=len(xx)
 if 12<=area<=150 and np.ptp(xx)<16 and np.ptp(yy)<16:points.append([float(xx.mean()+640),float(yy.mean()+116)])
rows=[]
manual_outer=[[[656,128],[676,128],[696,128],[716,128],[737,128],[757,128],[777,128],[797,128],[817,128],[837,128],[858,128],[878,128]],[[656,310],[676,310],[696,310],[716,310],[737,310],[757,310],[777,310],[797,310],[817,310],[837,310],[858,310],[878,310]]]
for ix,(lo,hi) in enumerate([(121,138),(142,159),(282,298),(302,318)]):
 pts=sorted([q for q in points if lo<q[1]<hi])
 if ix in [0,3]:pts=manual_outer[0 if ix==0 else 1]
 assert len(pts)==12,(lo,hi,len(pts),pts);rows.append(np.array(pts))
# Outer rows carry the installed sockets, inner rows are the separately visible uninstalled holes.
pitch_px=float(np.mean([np.diff(q[:,0]).mean()for q in rows]));scale=pitch_px/2.54;cx=float(np.mean([q[:,0].mean()for q in rows]));cy=float(np.mean([rows[0][:,1].mean(),rows[3][:,1].mean()]));outer_gap=(rows[3][:,1].mean()-rows[0][:,1].mean())/scale;inner_gap=(rows[2][:,1].mean()-rows[1][:,1].mean())/scale
base=json.loads((r/'baseboard-stage21/payload/web/platform/assets/lilygo-ttgo-t-display/model.json').read_text());anchors={q['id']:q for q in base['connectorAnchors']};native_rows=[q for q in base['parts']if q['name']in['gpio-pad-row-low-x-12p','gpio-pad-row-high-x-12p']];nativegap=abs(np.mean(native_rows[1]['boundsMm'],0)[1]-np.mean(native_rows[0]['boundsMm'],0)[1]);native_mean_x=np.mean([np.mean(q['boundsMm'],0)[0]for q in native_rows]);front_mean_pixel=1000-cx
rec={'sourceId':'lilygo-t-display-keyboard-official-photo-2','sourceSha256':hashlib.sha256((r/'sources/lilygo-t-display-keyboard-official-photo-2.jpg').read_bytes()).hexdigest(),'rearMeasured48HoleCentersPx':[q.tolist()for q in rows],'independentPitch2p54MmAssumption':'Nominal Classic twelve-position header pitch corroborated by module CAD; photo scale only, no manufacturing certification. Inner24 bright-hole components threshold155/area12..150, outer24 analyst-picked whole-ring centres with ±1.5px uncertainty. Outer shiny/solder ring components split under threshold; failed all48-automatic attempt is preserved in source notes, not silently treated as exact detector.','outerManualPickUncertaintyPx':1.5,'pixelsPerMm':scale,'outerSocketRowsGapEstimateMm':outer_gap,'innerUninstalledRowsGapEstimateMm':inner_gap,'nativeClassicOuterGapMm':nativegap,'outerGapResidualMm':outer_gap-nativegap,'nativeCadScaleApplied':1,'headerRowCentroidCanonicalAfterRz180X':-native_mean_x,'photoObservedBoardRearBoundsPx':[529,119,935,869],'bareExpanderSizeEstimateMm':[(935-529)/scale,(869-119)/scale],'bareExpanderUncertaintyMm':[.5,.8],'rearToFrontMirrorRequired':True,'sourceKeypadTail':'Nine physical solder sites visible, seven inner sites have trace landings; outer two functions unassigned. Electrical matrix7signals does not imply seven physical sites.','caseFrontRegistration':{'sourceId':'keyboard-stage26-detail-full','caseOuterBoundsPx':[211,318,494,841],'manufacturerBodySizeMm':[59.5,110,28],'pixelsPerMmXY':[283/59.5,523/110],'outerScreenBevelBoundsPx':[262,343,400,437],'innerScreenApertureBoundsPx':[270,351,392,428],'caseButtonCentersPx':[[463,348],[464,428]],'keypadInsetBoundsPx':[245,470,466,741],'pixelPickingUncertaintyPx':2,'AAWhitePromotionalPixelsNotFitted':True},'classicBorrowingQualification':{'sameClassicModuleOrientation':'USB and two round buttons at right in exact Keyboard pinmap, properRz180 from stage21 landscape frame.','wholeDisplayAssemblyRejectedForBlindReuse':'Stage21 nominal AA centred on schematic lumped glass does not establish Keyboard cased module AA/window location; full case photos give a left-offset aperture. Reconstruct actual visible module/window from same-SKU photos, preserve discrepancy, do not change original21 packet.','hiddenExactModuleVersionAndDieRemainUnknown':True,'allOriginalStage21InputsImmutable':True}}
(r/'source-photo-registration.json').write_text(json.dumps(rec,ensure_ascii=False,indent=2)+'\n');out=Image.fromarray(im);d=ImageDraw.Draw(out)
for row in rows:
 for x,y in row:d.ellipse((x-5,y-5,x+5,y+5),outline='red',width=1)
out.save(r/'photo-48-hole-independent-registration.png');print('48 holes: scale',scale,'outerGap',outer_gap,'native',nativegap,'innerGap',inner_gap)
