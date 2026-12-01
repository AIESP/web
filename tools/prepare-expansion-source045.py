#!/usr/bin/env python3
"""Freeze independently measured Source045 plans from reviewed manufacturer inputs.

No network or catalog/index writes. Exact SKU inputs only; all hidden geometry
remains estimated/unknown. Run per SKU before its source-locked reconstruction.
"""
from pathlib import Path
import argparse,hashlib,json,shutil
import numpy as np,cv2
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
INPUTS=ROOT/'docs/platform/evidence/m5-accessory-source045-inputs/safe'
ID='m5stack-atomic-dtu-lorawan-cn470-a152'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,j):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n')
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sku',choices=['A152-CN470'],required=True);args=ap.parse_args()
 source=INPUTS/args.sku;assets=ROOT/'web/platform/assets'/ID;assets.mkdir(parents=True,exist_ok=True)
 findings=json.loads((source/'source-findings.json').read_text());sources={}
 for name in ['pages','media','cad','software']:
  for r in json.loads((source/(name+'-source-journal.json')).read_text())['sources']:
   item={k:v for k,v in r.items()if k in ['id','url','status','fetchedAt','mediaType','bytes','sha256','archiveName']};item['resolvedUrl']=r.get('finalUrl',r['url']);item['title']=args.sku+' manufacturer source '+r['id'];item['kind']='official-product'if r['id']=='official-docs'else'product-photograph'if r['id'].startswith('photo-')else'source-reference';item['notes']='OriginalHTTP identity; unmirroredHTML/JSON/library bodies are acquisition-cache only, not frozen model inputs.'
   if item['id']in sources:assert sources[item['id']]==item
   sources[item['id']]=item
 retained=[]
 for r in findings['retainedSourceInputs']:
  sid=r['sourceId'];src=source/r['retainedPath'];assert sha(src)==r['retainedSha256']==r['originalHTTP']['sha256']
  name=('reference-photo-'+sid.split('-')[-1]+src.suffix)if sid.startswith('photo-')else'reference-dimension.png'if sid=='doc-image-14'else'reference-schematic.pdf'
  shutil.copyfile(src,assets/name);retained.append({'file':name,'sha256':sha(assets/name),'sourceId':sid})
 # Trace only the dimension sheet's actual M5 glyph. Raster outline location,
 # geometric scale and cut depth are explicit estimates, not manufacturer CAD.
 im=Image.open(assets/'reference-dimension.png').convert('L');crop=[4855,2035,5000,2140];a=np.array(im.crop(crop));mask=np.where(a<100,255,0).astype('uint8');contours,h=cv2.findContours(mask,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE);h=h[0];valid=[i for i,c in enumerate(contours)if h[i][3]<0 and cv2.contourArea(c)>10]
 allpts=np.concatenate([contours[i][:,0,:]for i in valid]);lo=allpts.min(0);hi=allpts.max(0);scale=6.4/(hi[0]-lo[0]);center=(lo+hi)/2
 def polygon(c):
  p=cv2.approxPolyDP(c,.2,True)[:,0,:];return [[round(-(float(x)-center[0])*scale,6),round(-(float(y)-center[1])*scale-8.2,6)]for x,y in p]
 polygons=[]
 for i in valid:
  holes=[];child=h[i][2]
  while child>=0:
   if cv2.contourArea(contours[child])>2:holes.append(polygon(contours[child]))
   child=h[child][0]
  polygons.append({'outline':polygon(contours[i]),'holes':holes})
 glyph={'basis':'image-measurement','sourceId':'doc-image-14','sourceSha256':sha(assets/'reference-dimension.png'),'cropXYXY':crop,'threshold':100,'contourMethod':'OpenCV RETR_CCOMP/CHAIN_APPROX_SIMPLE; DouglasPeucker0.2px; externalarea>10px; holearea>2px','widthMm':6.4,'worldCenterYMm':-8.2,'mapping':'RasterX reversed for actual rear view; rasterY reversed to world+Y; uniformscale from6.4mm photo-estimated glyph width. Cut depth0.18mm estimated.','polygons':polygons}
 write(assets/'drawing-m5-outline.json',glyph);retained.append({'file':'drawing-m5-outline.json','sha256':sha(assets/'drawing-m5-outline.json'),'sourceId':'doc-image-14','kind':'derived-trace'})
 for name in ['source-findings.json','software-role-findings.json']:
  shutil.copyfile(source/name,assets/name);retained.append({'file':name,'sha256':sha(assets/name),'kind':'structured-derived-facts'})
 limitations=[
  'Partial included product:1×functional HT3.96-4P loose wiring mate is not modeled; it is not a consumable exclusion. Body and included195mm antenna are bounded visual reconstructions, not complete mechanical/RF replicas.',
  'Exact currentA152-CN470 source only. No matching manufacturerCAD/PCB layout accepted; genericU184/AtomicTypeA assets are not substituted. Originaldrawing64.3mm overall disagrees with65.3mm text. Drawing controls the longitudinal reconstruction; physical fit/version difference unresolved.',
  'Shell walls, DIN clip/latch depth, internal spring/ribs, board thickness/extent and component heights are source-photo estimates. PCB photo shows one face only; supported reverse UNKNOWN retains unknown layout/stackup.',
  'The9Atom contacts are female socket estimates with open wells. Count and row orientation follow exact photos; localpin1, signal mating view, contact tolerances and host insertion remain unknown. All visualconnectionanchors disabled.',
  'Antenna total195mm is manufacturer nominal. Detached straight inspection pose and9.6mm coupling/7.2mm rod profile are bounded photo estimates (diameter uncertainty at least±1.5mm); source470MHz ink/knurlfinish, hinge/back/threads/contact/radiator and RF behavior unmodeled.',
  'GrovePORTA is originalAtom G25/G21 plus5V/GND, not a genericI2Chub or automaticQwiic3.3V compatibility. Lite/Matrix/S3/S3R GPIO maps are distinct. No new guestUART/RS485/LoRaWAN, physicalpower/current or cross-brand electricalapproval.'
 ]
 plan={'id':ID,'sku':args.sku,'title':'Atom DTU LoRaWAN-CN470','dimensions':[24,64.3,28.7],'officialDimensions':[24,65.3,28.7],'dimensionsSourceId':'doc-image-14','front':2,'back':8,'nativeComponentCount':0,'nativeInstalled':[],'cad':'No accepted exact-SKU CAD; independent currentdrawing/photograph reconstruction.','officialHardwareCommit':'98f478a296bf1cd28f1adf86e13a711c9ebe02fa','retainedSources':retained,'sources':list(sources.values()),'limitations':limitations,'generator':'tools/rebuild-expansion-source045.py','frozenInputs':'All model inputs are local retainedSources with hashes; no acquisition cache/network needed.','measuredPlan':{
  'frame':'mm; X width24, Y body-30..30, +YRF/Grove end; +Zfrontsourcepaper; drawing64.3 span-30..34.3. Rearfeatures source-viewX reversed toworld.','annotated':{'caseLongitudinalSpanMm':60,'overallLongitudinalSpanMm':64.3,'fullEndSpanMm':28.7,'lowerEndSpanMm':19.2,'rearPairedBorePitchMm':16,'pairedBoreOffsetFromLowerEndMm':24,'rearCircularPatternOffsetMm':32,'rearCircularPatternDiameterMm':12},
  'unannotatedEstimates':{'width24FromSpecification':24,'caseWallMm':1.3,'rearFloorFromZMm':2.5,'rearFloorThicknessMm':1.2,'outerRadiusMm':3,'topCoverLengthMm':33,'topCoverHeightMm':9.5,'exposedPCBSizeMm':[20.4,23.4,.8],'pcbCenterMm':[0,-13.3,17.8],'pcbMountBoreMm':1.0,'femaleSocketRowCentersXMm':[-8,8],'femaleSocketPitchMm':2.54,'femaleRowCounts':[4,5],'femaleSocketBodyMm':2.54,'boardTerminalPitchMm':3.96,'boardTerminalWidthMm':17.6,'RFBarrelRadiusMm':3.1,'RFBarrelCenterXMm':-6.7,'antennaDiametersMm':[9.6,7.2],'antennaPose':'detached straight inspection layout; hinge illustration only'},
  'textureRegions':[{'id':'front-paper','sourceId':'photo-2','cropXYXY':[297,159,514,474],'sizeMm':[21.5,31],'centerMm':[0,13.3,28.715],'basis':'own-source photo estimate; paperedgealpha rounded0.5mm; no fullproduct stretch'},{'id':'visible-pcb-face','sourceId':'photo-2','cropXYXY':[306,481,502,682],'sizeMm':[20.4,23.4],'centerMm':[0,-13.3,18.605],'holes':'Open female-socket banks and ownvisiblecentralaperture clipped independently; rearcasebores do not establishPCBholes. Photo shading is not geometry.'},{'id':'side-paper','sourceId':'photo-9','sourceQuadPx':[[262.7,330.3],[337.3,431.3],[341.3,463.7],[266.3,367.7]],'sizeMm':[24,5.6],'centerMm':[-12.015,8,12.5],'basis':'OwnsourceM5STACKpaper, projectivecorrection; size/placement estimated±1mm on lowercasewall, not PCB.'}],
  'frontDrawingMeasuredReferences':{'derivativeSizePx':[1800,1273],'bodyY':[413,776],'pcbY':[607,743],'boardCentralHoleY':677,'lowestSocketCenterY':728,'method':'Manualown linked drawing raster positions;60mm annotated body used forYscale. Boardcenter≈-13.3mm and lowestsocket≈-22mm, no siblingtemplate. At least±2px/±0.4mm interpretation error.'},
  'uncertainty':'Unannotated dimensions are boundedillustration allocations, not manufacturer or measuredphysical dimensions. At least±0.8mm for rowcenters/PCBoutline and±0.5mm for visiblepartheight; hidden thickness/fit unknown.'},
  'modelCompleteness':{'status':'partial','fullIncludedProductModeled':False,'body':'Independent source-limited reconstruction; hiddenmechanics/boardlayout/componentheights unknown','includedAntenna':'boundedpartialvisual195mmnominal; no RF/mating','unmodeledVisibleFeatures':['Antenna470MHzsourceink/knurledfinish; nominalbody/profile only','IndividualsmallPCBcomponents are flat sourceappearance; calibratedheight/stackup unavailable'],'unmodeledIncludedFunctionalComponents':[{'id':'loose-ht396-4p-mate','quantity':1,'name':'HT3.96-4P wiring terminal','kind':'functional-mating-connector','excludedAsConsumable':False,'sourceIds':['official-docs','photo-1'],'reason':'Hidden depth/contact profile/fit unannotated; not invented.'}]}}
 write(assets/'model-plan.json',plan)
 print(json.dumps({'id':ID,'planSha256':sha(assets/'model-plan.json'),'retainedInputs':len(retained),'glyphPolygons':len(polygons),'modelsGenerated':0}))
if __name__=='__main__':main()
