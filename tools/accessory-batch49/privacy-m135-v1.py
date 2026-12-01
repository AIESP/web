#!/usr/bin/env python3
"""Minimal opaque public derivatives of confirmed vendor serial/trace fields.

Original manufacturer bytes/receipts remain caller-private and are never copied
into the public tree. No decoded payload or serial value is stored. Official
PCN maps old printed label serial2a+2b and barcode separately from type/date.
"""
import json,hashlib
from pathlib import Path
import cv2,numpy as np
from PIL import Image,ImageDraw,ImageChops
cv2.setNumThreads(1)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
# Corresponding old-label corners: raw source TL,TR,BR,BL, with upright word
# orientation reversed180deg in these manufacturer views. Each is own observed
# surface, not a crossSKU label or a presumed QR payload.
LABELS={
 'photo-0':[[[237,642],[290,616],[322,658],[265,686]],[[500,551],[563,518],[590,566],[528,599]]],
 'photo-1':[[[423,479],[527,427],[587,499],[479,551]]],
 'photo-8':[[[362,532],[495,530],[496,631],[362,633]]],
}
REDACTIONS=[('vendor-serial-line-2a',[.055,.425,.60,.525]),('vendor-serial-line-2b',[.055,.625,.28,.705]),('unresolved-2d-trace-code',[.58,.53,.94,.92])]
PROTECTED=[('type-number',[.07,.28,.81,.38]),('production-date',[.06,.535,.29,.605])]
def polygon(H,r):
 x0,y0,x1,y1=r;return cv2.perspectiveTransform(np.float32([[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]]),H)[0].tolist()
def process(cache,out,packet):
 proof=[];derivations={};sources={s['id']:s for s in packet['sources']}
 for id,labels in LABELS.items():
  source=sources[id];raw=cache/source['archiveName'];assert sha(raw)==source['sha256'];before=Image.open(raw).convert('RGBA');im=before.copy();draw=ImageDraw.Draw(im);mask=Image.new('L',im.size,0);md=ImageDraw.Draw(mask);regions=[];protected=[]
  for instance,corners in enumerate(labels):
   clip=Image.new('L',im.size,255);clipcircle=None
   if id=='photo-0'and instance==1:
    clipcircle=[479,583,72.5];clip=Image.new('L',im.size,0);cx,cy,r=clipcircle;ImageDraw.Draw(clip).ellipse([cx-r,cy-r,cx+r,cy+r],fill=255)
   upright=np.float32([corners[2],corners[3],corners[0],corners[1]]);H=cv2.getPerspectiveTransform(np.float32([[0,0],[1,0],[1,1],[0,1]]),upright)
   for reason,bounds in REDACTIONS:
    poly=polygon(H,bounds);points=[tuple(round(v)for v in p)for p in poly];local=Image.new('L',im.size,0);ImageDraw.Draw(local).polygon(points,fill=255);local=ImageChops.multiply(local,clip);im.paste((42,48,43,255),(0,0,im.width,im.height),local);mask=ImageChops.lighter(mask,local);regions.append(dict(instance=instance,role=reason,labelBoundsUv=bounds,sourcePolygonPx=poly,roundedPolygonPx=points,clipSourceCirclePx=clipcircle))
   for name,bounds in PROTECTED:protected.append(dict(instance=instance,role=name,labelBoundsUv=bounds,sourcePolygonPx=polygon(H,bounds),clipSourceCirclePx=clipcircle))
  filename=id+'-public.webp';p=out/filename;im.save(p,format='WEBP',lossless=True,method=6);after=Image.open(p).convert('RGBA');b=np.array(before);c=np.array(after);m=np.array(mask)>0;diff=np.any(b!=c,axis=2);assert not diff[~m].any(),'Pixels outside declared masks changed';assert np.all(c[m,3]==255),'Privacy mask must be opaque';pchecks=[]
  for q in protected:
   roi=Image.new('L',im.size,0);ImageDraw.Draw(roi).polygon([tuple(round(v)for v in p)for p in q['sourcePolygonPx']],fill=255);clipcircle=q.get('clipSourceCirclePx')
   if clipcircle:
    clip=Image.new('L',im.size,0);cx,cy,r=clipcircle;ImageDraw.Draw(clip).ellipse([cx-r,cy-r,cx+r,cy+r],fill=255);roi=ImageChops.multiply(roi,clip)
   selected=np.array(roi)>0;assert not m[selected].any(),(id,q['role'],'mask touches protected field');originalpatch=b[selected].tobytes();publicpatch=c[selected].tobytes();assert originalpatch==publicpatch;pchecks.append(dict(**q,pixelCount=int(selected.sum()),originalSelectedPixelsSha256=hashlib.sha256(originalpatch).hexdigest(),publicSelectedPixelsSha256=hashlib.sha256(publicpatch).hexdigest(),byteIdentical=True,visiblePixelsOnly=True))
  box=Image.fromarray((diff*255).astype('uint8')).getbbox();record=dict(id=id+'-privacy',sourceId=id,sourceFilePrivate=source['archiveName'],sourceOriginalSha256=source['sha256'],file=filename,sha256=sha(p),bytes=p.stat().st_size,method='Only explicitly declared opaque RGBA polygons, then lossless WebP encode. No blur/inpainting/text replacement or global resampling.',fillRgba=[42,48,43,255],sourcePixels=list(im.size),changedPixelCount=int(diff.sum()),changedBoundingBoxPx=list(box),outsideDeclaredMasksChangedPixels=0,protectedTypeAndDate=pchecks,opaqueRegions=regions,origin='manufacturer-old-printed-label',classification='Vendor individual module serial2a+2b and unresolved 2D trace code; no claim of personalSN or successful payload decode.',sourceEvidenceIds=['ublox-label-change-pcn'],decoder=dict(kind='OpenCV4.12 QRCodeDetector',attempts=48,decoded=0,detected=1,payload='unknown; no decoded payload or serial value retained'))
  derivations[id]=record;packet['retainedInputs'].append(dict(file=filename,sourceId=id,sha256=record['sha256'],derivationId=record['id']));sources[id]['notes']='Original manufacturer source/receipt stays private cache only. Public lossless derivative '+filename+' has minimum opaque vendor serial/trace regions; exact input/output hashes, polygons, protected type/date and unchanged-outside-mask proof in publicImageDerivations. Original source bytes are not the public derivative.';proof.append(record)
  # Do not leave original unredacted bytes at any public path.
  (out/source['archiveName']).unlink(missing_ok=True)
 pcn=cache/'privacy-review/ublox-label-change-pcn.pdf.receipt.json';r=json.loads(pcn.read_text());assert sha(pcn.with_name('ublox-label-change-pcn.pdf'))==r['sha256'];props={'id','title','url','resolvedUrl','status','fetchedAt','mediaType','bytes','sha256','archiveName','kind'};s={k:v for k,v in r.items()if k in props};s['notes']='Official PCN source read for printed-label serial/date/type/barcode classification, not exact sample payload decoding; original research PDF remains private cache, no pixel dependency.';packet['sources']=[q for q in packet['sources']if q['id']!=s['id']]+[s];packet['publicImageDerivations']=derivations
 packet['privacyReview']=dict(status='minimum-opaque-public-derivatives',officialClassificationSourceId=s['id'],oldPrintedLabel=True,serialField='manufacturer individual part serial, no personal identity inference',barcodePayload='unknown (no successful decode)',rawOriginals='caller-private cache only; not copied or served',derivatives=proof)
 return packet
