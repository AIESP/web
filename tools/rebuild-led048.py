#!/usr/bin/env python3
"""Offline A093/A093-B/A093-C bounded straight inspection models, no guest behavior.

Plans freeze all numerical estimates and photo UVs. Board/gel thickness and endpoint
internals are display estimates, not target CAD or manufactured strip calibration.
"""
import argparse, hashlib, json, math, shutil
from pathlib import Path
import cv2, numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[1]
IDS=['m5stack-unit-rgb-led-strip-a093','m5stack-unit-rgb-led-strip-a093-b','m5stack-unit-rgb-led-strip-a093-c']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def put(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
def box(size,center):return trimesh.creation.box(size,transform=trimesh.transformations.translation_matrix(center))
def wire(points,r):
 points=np.array(points,float);t=np.gradient(points,axis=0);t/=np.linalg.norm(t,axis=1)[:,None];v=[];faces=[];n=12
 for p,d in zip(points,t):
  u=np.cross(d,[0,0,1]);u/=np.linalg.norm(u);w=np.cross(d,u)
  v.extend(p+r*(math.cos(a)*u+math.sin(a)*w)for a in np.linspace(0,math.tau,n,endpoint=False))
 for i in range(len(points)-1):
  for j in range(n):
   a=i*n+j;b=i*n+(j+1)%n;c=(i+1)*n+j;d=(i+1)*n+(j+1)%n
   faces.extend([[a,d,c],[a,b,d]])
 v.extend([points[0],points[-1]]);start=len(v)-2;end=len(v)-1
 for j in range(n):faces.extend([[start,(j+1)%n,j],[end,(len(points)-1)*n+j,(len(points)-1)*n+(j+1)%n]])
 m=trimesh.Trimesh(vertices=v,faces=faces,process=False);m.fix_normals();assert m.is_watertight and m.volume>0;return m
def texture(src,out,p):
 s=p['photoRectification'];im=np.array(Image.open(src/s['sourceFile']).convert('RGBA'));w,h=s['pixels'];H=cv2.getPerspectiveTransform(np.float32(s['quadXY']),np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]]));cell=Image.fromarray(cv2.warpPerspective(im,H,(w,h),flags=cv2.INTER_CUBIC));alpha=Image.new('L',(w,h),255);dr=ImageDraw.Draw(alpha)
 for rect in s['pcbExcludeRectangles']:dr.rectangle(rect,fill=0)
 pcb=cell.copy();pcb.putalpha(alpha);pcb.save(out/'pcb-cell-photo.png')
 cell.crop(tuple(s['LEDrectifiedCropXYXY'])).save(out/'led-package-photo.png')
 unknown=Image.new('RGBA',(512,128));dr=ImageDraw.Draw(unknown);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',100);dr.text((256,64),'UNKNOWN',font=font,anchor='mm',fill='#252823');unknown.save(out/'pcb-unknown.png')
 return [{'file':'pcb-cell-photo.png','sourceFile':s['sourceFile'],'sourceSha256':sha(src/s['sourceFile']),'homographyOriginalToRectified':H.tolist(),'quadXY':s['quadXY'],'outputPixels':[w,h],'excludeRectangles':s['pcbExcludeRectangles'],'method':'Shared official unlit front photograph rectified as a local visual cell. LED/passive/pad pixels masked from board plane, actual package face is separate. Repetition is an explicitly estimated inspection layout, not manufactured coordinates or guest chain mapping.'},{'file':'led-package-photo.png','sourceFile':s['sourceFile'],'homographyOriginalToRectified':H.tolist(),'rectifiedCropXYXY':s['LEDrectifiedCropXYXY'],'method':'Original unlit source pixels only; no rainbow or simulated emission baked in.'},{'file':'pcb-unknown.png','method':'Author annotation; bold100px/512x128, independent of manufacturer printing.'}]
def make_plan(id):
 src=ROOT/'web/platform/assets'/id;s=json.load(open(src/'source-plan.json'));L=s['knownNominal']['activeStripLengthMm'];N=s['knownNominal']['LEDCount'];partial='平直检查姿态有限预览：封胶/FPC厚度、端头内部与各灯实际坐标尚未精确复原；不代表出厂卷姿或可直接插合的整机CAD。'
 p={'schemaVersion':'1','id':id,'sku':s['sku'],'sourceStage':'Exact source acquisition frozen separately in source-plan.json; no re-fetch during model generation.','retainedInputs':{**s['retainedInputs'],'source-plan.json':sha(src/'source-plan.json')},'reproducer':{'file':'tools/rebuild-led048.py','sha256':sha(__file__)},'nominal':s['knownNominal'],'pose':'Straight inspection layout of specified active length, with estimated integral pigtails. This is not the packaged coil pose.','nativeCad':{'selectedComponents':[],'search':s['manufacturerCADSearch'],'notes':'No exact target CAD/PCB found in inspected complete fixed official tree; U003 CAD not substituted.'},'photoRectification':{'sourceFile':'shop-photo-6.jpg','sourceId':'shop-photo-6','quadXY':[[46,369],[106,356],[113,389],[53,402]],'pixels':[334,200],'pcbExcludeRectangles':[[100,42,201,146],[209,76,241,161],[0,0,30,199],[266,0,333,199]],'LEDrectifiedCropXYXY':[109,53,187,134],'scope':'Shared family unlit cell only; no unique physical position/count certification from this image.'},'estimates':{'FPCcarrierThicknessMm':.1,'gelTopZMm':1.65,'gelSideWidthMm':.25,'LEDpackageSizeMm':[5,5,1.4],'displayCellPitchMm':L/N,'pigtailAxialLengthMm':85,'wireRadiusMm':.55,'endHousingSizeMm':[12,9,5],'endHousingWallMm':.8,'contactPitchMm':2.5,'contactDepthMm':3.3,'uncertainty':'5x5 package family and 10mm board width are source nominal. Height/profile/wire/contact dimensions and repeated uniform coordinates are bounded visual estimates from shared family photo, not datasheet or PCB engineering.'},'modelCompleteness':{'status':'partial','scope':'bounded-straight-functional-strip-with-integral-wire-end-envelopes','fullIncludedProductModeled':False},'omittedComponents':[{'id':'hidden-pcb-routing-and-exact-gel-profile','kind':'unknown-internal-geometry','notes':'Hidden copper/layers, exact encapsulation cross-section and terminal internals not reconstructed. Integral visible three-wire ends are modeled as estimates, not omitted consumables.'}],'limitations':[partial,'Static visual-only; no SK6812/RMT/guest output or U003 runtime inheritance. No ledIndex fields or active controls.','A093/B/C exact storefront variants define length/count; Shopify featured_image=null and shared family photos do not define each packaged coil or physical per-LED coordinates.','No separate rigid shell: PCB, LED, gel and connector materials remain fixed in gold/purple presets.','Strip red=5V / white=GND / green=DATA differs from Grove conversion cable colors. Physical end pin1/mating/mirror unknown, all anchors allowConnections=false.','Official docs5V@2A/m versus shop±18W/m conflict retained; no direct host-port power approval.','Ordinary included10cm Grove conversion cable is excluded from independent consumable modeling; integral functional strip pigtails are present.','CPU and actual loader checks are qualitative geometry/material evidence; no browserGPU,1:1fit, hardware or guest acceptance.'],'presentation':{'bodySizeMm':[L,10,1.7],'inspectionGroups':[],'focusTargets':[{'id':'first-section','label':'首段与背面UNKNOWN','partId':'pcb-main'},{'id':'end-a','label':'端头A（针序未知）','partId':'end-a-housing'},{'id':'end-b','label':'端头B（针序未知）','partId':'end-b-housing'}],'notes':'The first30mm carrier mesh is a computational partition of the same continuous FPC solely for reachable focus. It is not another physical board and does not move independently. No parts hidden or moved by focus.'},'referencePhotos':[{'sourceId':'shop-photo-6','file':'shop-photo-6.jpg','view':'shared-family unlit front and both functional ends'},{'sourceId':'shop-photo-7','file':'shop-photo-7.jpg','view':'ordinary included conversion cable reference, not a separate SKU'}],'connectorAnchors':[],'provenance':{'sources':s['sources'],'sourceArchives':s['sourceArchives'],'licenseNotes':'Official source photos retained for product-identification/reproducible visual review; original manufacturer copyright retained, no new permission claimed.'}}
 for sign,name in [(-1,'a'),(1,'b')]:p['connectorAnchors'].append({'id':'end-'+name,'type':'three-wire-latching-inline-reference','centerMm':[sign*(L/2+(103 if name=='a' else 108)),0,2.9],'outwardNormal':[sign,0,0],'pin1Orientation':'unknown','allowConnections':False,'sourceIds':['shop-photo-6','official-docs'],'notes':'Approximate source-visible integral endpoint mouth only; connector vendor, exact contact order/gender/mirror/fit uncertified. No connected wire to another product.'})
 return p
def build(id,output):
 src=ROOT/'web/platform/assets'/id;p=json.load(open(src/'model-plan.json'));assert p['reproducer']['sha256']==sha(__file__);out=Path(output);out.mkdir(parents=True,exist_ok=True)
 for file,expected in p['retainedInputs'].items():
  assert sha(src/file)==expected,file
  if src.resolve()!=out.resolve():shutil.copyfile(src/file,out/file)
 if src.resolve()!=out.resolve():shutil.copyfile(src/'model-plan.json',out/'model-plan.json')
 textures=texture(src,out,p);parts=[];buffers=[];offset=0;bounds=[];mesh_checks=[]
 def add(name,m,role,color,notes,material=None):
  nonlocal offset
  assert m.is_watertight and m.volume>0,(name,m.is_watertight,m.volume)
  a=np.concatenate([m.vertices[m.faces].reshape(-1,3),np.repeat(m.face_normals,3,axis=0)],axis=1).astype('<f4');a[np.abs(a)<1e-10]=0
  r={'name':name,'role':role,'color':color,'sourceIds':['shop-photo-6','official-docs'],'basis':'image-measurement','notes':notes,'byteOffset':offset,'vertexCount':len(a),'boundsMm':a[:,:3].reshape(-1,3).min(0).tolist()+a[:,:3].reshape(-1,3).max(0).tolist()}
  r['boundsMm']=[r['boundsMm'][:3],r['boundsMm'][3:]]
  if material:r['material']=material
  parts.append(r);buffers.append(a.tobytes());offset+=a.nbytes;bounds.append(np.array(r['boundsMm']));mesh_checks.append({'id':name,'closed':True,'signedVolumeMm3':float(m.volume)})
 L=p['nominal']['activeStripLengthMm'];N=p['nominal']['LEDCount'];pitch=L/N;left=-L/2;derived=[]
 notes='Same continuous white FPC; computational mesh split at30mm for actual public focus only. Nominal length/width source-backed; .1mm display thickness estimated, routing UNKNOWN.'
 add('pcb-main',box([30,10,.1],[left+15,0,0]),'pcb','#e9e9df',notes)
 add('pcb-main-remainder',box([L-30,10,.1],[15,0,0]),'pcb','#e9e9df',notes)
 # Semi-transparent side/top encapsulation envelope: no rigid, recolorable shell.
 for y in [-5.125,5.125]:add('encapsulation-side-'+str(y),box([L,.25,1.7],[0,y,.8]),'component','#eff3ed','Clear weatherproof coating display envelope. IP65 source claim does not constrain exact cured thickness/profile.',{'opacity':.22,'roughness':.25})
 add('encapsulation-top',box([L,10,.08],[0,0,1.61]),'component','#edf2ed','Estimated clear top envelope; no claim of exact encapsulation cross-section.',{'opacity':.12,'roughness':.22})
 for i in range(N):
  x=left+(i+.5)*pitch
  add('led-package-'+str(i),box([5,5,1.4],[x,0,.75]),'component','#eeeeda','5050 source family5mm XY; package height1.4mm is visual estimate. Uniform display position not electrically calibrated chain index.')
  pads=trimesh.util.concatenate([box([1.6,2.2,.03],[left+(i+.98)*pitch,y,.07])for y in [-3,0,3]])
  add('visible-pad-set-'+str(i),pads,'component','#c78e3c','Three source-visible gold pads per repeated inspection cell; estimated positions/shapes, not recreated PCB artwork.')
  add('visible-passive-'+str(i),box([.9,1.8,.6],[x+3.6,0,.35]),'component','#b1ab88','Source-visible small passive envelope; exact value/model/footprint unknown.')
  derived.extend([{'id':'pcb-cell-photo-'+str(i),'kind':'label','texture':'pcb-cell-photo.png','supportPart':'pcb-main'if x<left+30 else'pcb-main-remainder','geometry':{'sizeMm':[pitch,10],'centerMm':[x,0,.065],'rotation':[0,0,0]},'sourceIds':['shop-photo-6'],'basis':'image-measurement','notes':'Rectified shared source local visual cell, raised packages and pads masked; repeated display arrangement not manufactured physical coordinates.'},{'id':'led-source-face-'+str(i),'kind':'label','texture':'led-package-photo.png','supportPart':'led-package-'+str(i),'geometry':{'sizeMm':[4.4,4.4],'centerMm':[x,0,1.465],'rotation':[0,0,0]},'sourceIds':['shop-photo-6'],'basis':'image-measurement','notes':'Actual unlit package source pixels only; independent fixed material and no guest ledIndex.'}])
 for sign,name in [(-1,'a'),(1,'b')]:
  hx=sign*(L/2+97);h=[]
  # Open three-contact channel: no solid black block over the insertion mouth.
  h.append(box([.8,9,5],[hx+sign*2.3,0,2.9])) # Estimated recessed dielectric cavity end, not a through-tunnel to the far strip.
  h.extend([box([12,9,.8],[hx,0,.8]),box([12,9,.8],[hx,0,5]),box([12,.8,3.4],[hx,-4.1,2.9]),box([12,.8,3.4],[hx,4.1,2.9]),box([12,.55,3.4],[hx,-1.25,2.9]),box([12,.55,3.4],[hx,1.25,2.9])])
  add('end-'+name+'-housing',trimesh.util.concatenate(h),'connector','#272d29','Source visible black locking3P envelope, estimated12×9×5. Recess ends at an estimated internal dielectric plane; no through-tunnel to opposite world background. Cavity/wall/contact dimensions are bounded photo estimates; exact vendor/pin1/gender not certified.')
  add('end-'+name+'-latch',box([5,3,1],[hx,0,5.9]),'connector','#272d29','Photo-observed latch envelope, estimated shape/height.')
  for index,(y,color)in enumerate([(-2.5,'#d33528'),(0,'#e2e4dc'),(2.5,'#22a675')]):
   pts=[[sign*(L/2+1),y,.7],[sign*(L/2+14),y,1.5],[sign*(L/2+40),y+sign*1.3,3],[sign*(L/2+70),y+.5*sign,3],[sign*(L/2+91),y,2.9]]
   add('integral-'+name+'-wire-'+str(index),wire(pts,.55),'component',color,'Integral functional strip pigtail, visible source wire colors red/white/green. Display length/curvature/radius estimated; these are not a connected inter-device cable or certified physical pin order.')
   # Recessed exposed contacts in each hollow channel.
   
   if name=='b':add('end-b-visible-guide-'+str(index),box([5,1.8,.8],[hx+8.5,y,2.15]),'connector','#272d29','Lower endpoint in official unlit photograph has three exposed guide/contact tongues, unlike opposite enclosed socket. Projection5mm is photo-estimated; no exact connector gender or fit certification.')
   add('end-'+name+'-contact-'+str(index),box([3.3 if name=='a' else 6,.5,.5],[hx+sign*3.2 if name=='a'else hx+7.8,y,2.9]),'connector','#b7b6a4','Recessed opposite endpoint or visibly projecting lower-end contact envelope, per official unlit photograph. Exact spring/pin internals or physical signal assignment unknown.')
  add('integral-'+name+'-white-boot',box([8,10.4,1.8],[sign*(L/2+2.5),0,.8]),'component','#e6e9df','Source-visible light strain-relief envelope; exact molded profile/thickness unknown, explicitly estimated.')
 derived.append({'id':'pcb-unknown-back','kind':'label','texture':'pcb-unknown.png','supportPart':'pcb-main','geometry':{'sizeMm':[15,3.4],'centerMm':[left+15,0,-.09],'rotation':[0,math.pi,0]},'sourceIds':['shop-photo-6','official-docs'],'basis':'image-measurement','notes':'Independent UNKNOWN annotation on first section back; reached with declared public focus and flip. Hidden routing/back artwork not invented.'})
 assert len(parts)<=512
 (out/'geometry.bin').write_bytes(b''.join(buffers));lo=np.stack(bounds)[:,0].min(0);hi=np.stack(bounds)[:,1].max(0)
 dimensions=dict(zip(['width','height','depth'],(hi-lo).tolist()))
 meta={'schemaVersion':'1','id':id,'unit':'mm','binary':'geometry.bin','strideFloats':6,'parts':parts,'derivedParts':derived,'dimensions':dimensions,'manufacturerModuleDimensions':{'width':L,'height':10,'depth':None,'notes':'Official active strip L×10mm. Thickness unknown; full display envelope includes estimated integral pigtails.'},'inspectionLayoutEnvelopeMm':{'min':lo.tolist(),'max':hi.tolist()},'presentation':p['presentation'],'textures':textures,'referencePhotos':p['referencePhotos'],'connectorAnchors':p['connectorAnchors'],'sourceTransform':p['nativeCad'],'completeness':p['modelCompleteness'],'omittedComponents':p['omittedComponents'],'provenance':p['provenance'],'limitations':p['limitations']}
 meta['artifacts']={f.name:sha(f)for f in sorted(out.iterdir())if f.is_file()and f.name!='model.json'};put(out/'model.json',meta)
 return {'id':id,'modelSha256':sha(out/'model.json'),'geometrySha256':sha(out/'geometry.bin'),'closedPositiveVolumeParts':mesh_checks,'parts':len(parts),'derivedParts':len(derived),'fullBoundsMm':[lo.tolist(),hi.tolist()],'activeFPCSubsetMm':[L,10,.1],'status':'partial visual-only; validation pending'}
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--plan',action='store_true');ap.add_argument('--output',type=Path,required=True);ap.add_argument('--publish',action='store_true');ap.add_argument('ids',nargs='*',choices=IDS);a=ap.parse_args()
 for id in a.ids or IDS:
  src=ROOT/'web/platform/assets'/id
  if a.plan:put(src/'model-plan.json',make_plan(id))
  output=a.output/id
  if not a.publish and(ROOT/'web/platform/assets').resolve()in output.resolve().parents:ap.error('Scratch output required unless --publish')
  report=build(id,output)
  if a.publish:put(ROOT/'docs/platform/evidence/led048-geometry-stage'/str(id+'.json'),report)
  elif(src/'model.json').exists():assert(src/'model.json').read_bytes()==(output/'model.json').read_bytes(),'Offline model differs'
  print(json.dumps({k:v for k,v in report.items()if k!='closedPositiveVolumeParts'}))
if __name__=='__main__':main()
